import React, { useEffect, useRef, useState } from 'react';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import Container from '@cloudscape-design/components/container';
import Tabs from '@cloudscape-design/components/tabs';
import Button from '@cloudscape-design/components/button';
import Box from '@cloudscape-design/components/box';
import Alert from '@cloudscape-design/components/alert';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Spinner from '@cloudscape-design/components/spinner';
import {
  flociRunCommand,
  flociSessionManagerStatus,
  isNetworkError,
  describeError,
} from '../floci';

const randomId = () => Math.random().toString(16).slice(2, 10);

// Session Manager: a shell in the browser — no SSH key, no open port 22.
// Each line runs inside the instance through SSM Run Command.
function SessionTerminal({ instance, onEnd, onFlociLost }) {
  const sessionId = useRef(`student-${randomId()}${randomId()}`).current;
  const [lines, setLines] = useState([
    { kind: 'info', text: `Starting session with SessionId: ${sessionId}` },
    {
      kind: 'info',
      text: 'Note: in this guide each command runs on its own — variables and `cd` don’t carry over. Join steps with && on one line.',
    },
  ]);
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'nearest' });
  }, [lines, running]);

  const run = async () => {
    const command = input.trim();
    if (!command || running) return;
    setInput('');
    setHistory((h) => [command, ...h].slice(0, 50));
    setHistoryIndex(-1);
    setLines((l) => [...l, { kind: 'cmd', text: command }]);
    if (command === 'clear') {
      setLines([]);
      return;
    }
    if (command === 'exit') {
      onEnd();
      return;
    }
    setRunning(true);
    try {
      const res = await flociRunCommand(instance.id, command);
      const out = [];
      if (res.stdout)
        out.push({ kind: 'out', text: res.stdout.replace(/\n$/, '') });
      if (res.stderr)
        out.push({ kind: 'err', text: res.stderr.replace(/\n$/, '') });
      if (!res.stdout && !res.stderr && res.status !== 'Success') {
        out.push({
          kind: 'err',
          text: `Command ${res.status} (exit code ${res.code})`,
        });
      }
      setLines((l) => [...l, ...out]);
    } catch (e) {
      if (isNetworkError(e)) onFlociLost();
      setLines((l) => [...l, { kind: 'err', text: describeError(e) }]);
    } finally {
      setRunning(false);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      run();
    } else if (e.key === 'ArrowUp' && history.length) {
      e.preventDefault();
      const i = Math.min(historyIndex + 1, history.length - 1);
      setHistoryIndex(i);
      setInput(history[i]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const i = historyIndex - 1;
      setHistoryIndex(Math.max(i, -1));
      setInput(i >= 0 ? history[i] : '');
    }
  };

  return (
    <div className="ssm-session">
      <div className="ssm-session-bar">
        <span>
          Session ID: {sessionId} &nbsp;&nbsp; Instance ID: {instance.id}
        </span>
        <Button onClick={onEnd}>Terminate</Button>
      </div>
      <div className="ssm-terminal" onClick={() => inputRef.current?.focus()}>
        {lines.map((line, i) => (
          <pre key={i} className={`ssm-line ssm-${line.kind}`}>
            {line.kind === 'cmd' ? `sh-5.2$ ${line.text}` : line.text}
          </pre>
        ))}
        {running ? (
          <div className="ssm-running">
            <Spinner /> running…
          </div>
        ) : (
          <div className="ssm-prompt">
            <span>sh-5.2$&nbsp;</span>
            <input
              ref={inputRef}
              autoFocus
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              spellCheck={false}
              autoComplete="off"
              aria-label="Command"
            />
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}

const PROBLEMS = {
  'not-running': 'The instance is not in the running state.',
  'no-role':
    'The instance has no IAM role. Session Manager needs an IAM instance profile that allows the SSM Agent to register (the AmazonSSMManagedInstanceCore policy).',
  'no-ssm-policy':
    'The IAM role attached to the instance doesn’t have the AmazonSSMManagedInstanceCore policy, so the SSM Agent can’t register the instance with Systems Manager.',
};

function SessionManagerTab({ instance, real, onStart, onFlociLost }) {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!real) return;
    let cancelled = false;
    setStatus(null);
    setError(null);
    flociSessionManagerStatus(instance)
      .then((s) => !cancelled && setStatus(s))
      .catch((e) => {
        if (isNetworkError(e)) onFlociLost();
        if (!cancelled) setError(describeError(e));
      });
    return () => {
      cancelled = true;
    };
  }, [instance, real, onFlociLost]);

  return (
    <Container>
      <SpaceBetween size="m">
        <Box>
          <Box variant="strong">Session Manager usage:</Box>
          <ul className="ssm-usage">
            <li>
              Connect to your instance without SSH keys or a bastion host.
            </li>
            <li>No inbound ports to open: port 22 can stay closed.</li>
            <li>Access is controlled with IAM, and sessions can be logged.</li>
          </ul>
        </Box>
        {!real && (
          <Alert type="info">
            Session Manager needs real mode: connect Floci on the guide page.
          </Alert>
        )}
        {error && <Alert type="error">{error}</Alert>}
        {real && !status && !error && <Spinner />}
        {status && !status.ok && (
          <Alert type="warning" header="SSM Agent is not online">
            We weren&apos;t able to connect to your instance.{' '}
            {PROBLEMS[status.reason]}
          </Alert>
        )}
        <Box float="right">
          <Button variant="primary" disabled={!status?.ok} onClick={onStart}>
            Connect
          </Button>
        </Box>
      </SpaceBetween>
    </Container>
  );
}

export default function ConnectView({ instance, real, onCancel, onFlociLost }) {
  const [tab, setTab] = useState('session-manager');
  const [session, setSession] = useState(false);

  if (session) {
    return (
      <ContentLayout
        header={
          <Header variant="h1" description="Session Manager">
            {instance.id}
            {instance.name ? ` (${instance.name})` : ''}
          </Header>
        }
      >
        <SessionTerminal
          instance={instance}
          onEnd={() => setSession(false)}
          onFlociLost={onFlociLost}
        />
      </ContentLayout>
    );
  }

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description={`Connect to your instance ${instance.id}${instance.name ? ` (${instance.name})` : ''} using any of these options`}
          actions={<Button onClick={onCancel}>Cancel</Button>}
        >
          Connect to instance
        </Header>
      }
    >
      <Tabs
        activeTabId={tab}
        onChange={(e) => setTab(e.detail.activeTabId)}
        tabs={[
          {
            id: 'instance-connect',
            label: 'EC2 Instance Connect',
            content: (
              <Container>
                <Alert type="info">
                  Not available in this guide — use Session Manager.
                </Alert>
              </Container>
            ),
          },
          {
            id: 'session-manager',
            label: 'Session Manager',
            content: (
              <SessionManagerTab
                instance={instance}
                real={real}
                onStart={() => setSession(true)}
                onFlociLost={onFlociLost}
              />
            ),
          },
          {
            id: 'ssh',
            label: 'SSH client',
            content: (
              <Container>
                <SpaceBetween size="s">
                  <Box>
                    SSH needs the instance&apos;s private key (
                    {instance.keyName && instance.keyName !== '-'
                      ? instance.keyName
                      : 'no key pair assigned'}
                    ) and an inbound rule for port 22 in its security group.
                  </Box>
                  <Alert type="info">
                    In this guide, connect with Session Manager: no key and no
                    open port needed.
                  </Alert>
                </SpaceBetween>
              </Container>
            ),
          },
        ]}
      />
    </ContentLayout>
  );
}
