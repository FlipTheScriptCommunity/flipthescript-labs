import React, { useEffect, useState } from 'react';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import Container from '@cloudscape-design/components/container';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import Tabs from '@cloudscape-design/components/tabs';
import Alert from '@cloudscape-design/components/alert';
import Button from '@cloudscape-design/components/button';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import Box from '@cloudscape-design/components/box';
import SpaceBetween from '@cloudscape-design/components/space-between';
import ButtonDropdown from '@cloudscape-design/components/button-dropdown';
import Table from '@cloudscape-design/components/table';
import CodeEditor from './CodeEditor';
import AddTriggerModal from './AddTriggerModal';
import MonitorTab from './MonitorTab';
import { DeleteTriggerModal } from './LambdaModals';
import { DEFAULT_EVENT, MEMORY_LIMITS, TIMEOUT_LIMITS } from '../data';
import { invoke } from '../runtime';
import {
  flociDeployCode,
  flociInvoke,
  flociUpdateConfiguration,
  flociRemoveS3Trigger,
  flociGetPolicy,
  flociUpdateEnvironment,
  reportActivity,
  isNetworkError,
  describeError,
} from '../floci';

// Real mode (Floci connected, see ../floci.js): Deploy, Test and
// configuration changes go to the real function in Floci, and Add trigger /
// Monitor become available. Otherwise everything stays in the browser.

const formatTimeout = (seconds) =>
  seconds >= 60
    ? `${Math.floor(seconds / 60)} min ${seconds % 60} sec`
    : `0 min ${seconds} sec`;

function Overview({ fn, real, onAddTrigger, onShowTriggers }) {
  return (
    <Container header={<Header variant="h2">Function overview</Header>}>
      <SpaceBetween size="l">
        <div className="lambda-diagram">
          <div className="lambda-diagram-triggers">
            {fn.triggers.map((t) => (
              <button
                type="button"
                key={
                  t.id || `${t.bucket}-${t.events[0]}-${t.prefix}-${t.suffix}`
                }
                className="lambda-diagram-trigger"
                onClick={onShowTriggers}
                title="View in Configuration > Triggers"
              >
                <div
                  className="lambda-diagram-icon lambda-diagram-icon-s3"
                  aria-hidden
                >
                  S3
                </div>
                <div>
                  <Box fontWeight="bold">S3</Box>
                  <Box variant="small" color="text-body-secondary">
                    {t.bucket}
                  </Box>
                </div>
              </button>
            ))}
            <Button iconName="add-plus" disabled={!real} onClick={onAddTrigger}>
              Add trigger
            </Button>
          </div>
          <div className="lambda-diagram-function">
            <div className="lambda-diagram-icon" aria-hidden>
              λ
            </div>
            <div>
              <Box fontWeight="bold">{fn.name}</Box>
              <Box variant="small" color="text-body-secondary">
                Layers (0)
              </Box>
            </div>
          </div>
          <div className="lambda-diagram-destination">
            <Button iconName="add-plus" disabled>
              Add destination
            </Button>
          </div>
        </div>
        <KeyValuePairs
          columns={3}
          items={[
            { label: 'Description', value: '—' },
            {
              label: 'Last modified',
              value: new Date(fn.lastModified).toUTCString(),
            },
            {
              label: 'Function ARN',
              value: (
                <CopyToClipboard
                  variant="inline"
                  textToCopy={fn.arn}
                  copySuccessText="ARN copied"
                  copyErrorText="ARN failed to copy"
                />
              ),
            },
            {
              label: 'Function URL',
              value: fn.functionUrl ? (
                <SpaceBetween size="xxxs">
                  <span dir="ltr">{fn.functionUrl.url}</span>
                  <Box variant="small" color="text-body-secondary">
                    Auth type: {fn.functionUrl.authType}
                  </Box>
                </SpaceBetween>
              ) : (
                '—'
              ),
            },
            { label: 'Runtime', value: fn.runtime.label },
            { label: 'Architecture', value: fn.architecture },
          ]}
        />
      </SpaceBetween>
    </Container>
  );
}

function ExecutionResults({ result, ranUndeployed }) {
  if (!result) {
    return (
      <Container header={<Header variant="h2">Execution results</Header>}>
        <Box color="text-body-secondary">
          Choose Test to invoke your function with the test event. The response
          and logs will appear here.
        </Box>
      </Container>
    );
  }
  const succeeded = result.status === 'Succeeded';
  return (
    <Container
      header={
        <Header variant="h2" description={`Request ID: ${result.requestId}`}>
          Execution results
        </Header>
      }
    >
      <SpaceBetween size="l">
        {ranUndeployed && (
          <Alert type="warning">
            You have changes that aren&apos;t deployed. This test ran the last
            deployed version of your code — choose Deploy to test your latest
            changes.
          </Alert>
        )}
        <StatusIndicator type={succeeded ? 'success' : 'error'}>
          Status: {result.status}
        </StatusIndicator>
        <KeyValuePairs
          columns={4}
          items={[
            { label: 'Duration', value: `${result.durationMs.toFixed(2)} ms` },
            { label: 'Billed duration', value: `${result.billedMs} ms` },
            {
              label: 'Resources configured',
              value: `${result.memoryMb} MB`,
            },
            {
              label: 'Max memory used',
              value: `${result.maxMemoryUsedMb} MB${result.initMs !== null ? ` (init ${result.initMs.toFixed(2)} ms)` : ''}`,
            },
          ]}
        />
        <div>
          <Box variant="awsui-key-label">Response</Box>
          <pre className="lambda-logs" dir="ltr">
            {JSON.stringify(result.response, null, 2)}
          </pre>
        </div>
        <div>
          <Box variant="awsui-key-label">Function Logs</Box>
          <pre className="lambda-logs" dir="ltr">
            {result.logs}
          </pre>
        </div>
      </SpaceBetween>
    </Container>
  );
}

function CodeTab({ fn, setFn, real, onFlociLost }) {
  const [draft, setDraft] = useState(fn.code);
  const [deploying, setDeploying] = useState(false);
  const [deployMessage, setDeployMessage] = useState(null);
  const [deployError, setDeployError] = useState(null);
  const [eventName, setEventName] = useState('MyEventName');
  const [eventJson, setEventJson] = useState(DEFAULT_EVENT);
  const [eventError, setEventError] = useState(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [ranUndeployed, setRanUndeployed] = useState(false);
  // The first invoke after creating or deploying is a cold start: Lambda
  // has to load the code first, which shows up as "Init Duration".
  const [coldStart, setColdStart] = useState(true);

  const dirty = draft !== fn.code;

  const deploy = async () => {
    setDeploying(true);
    setDeployMessage(null);
    setDeployError(null);
    if (real) {
      try {
        await flociDeployCode(fn, draft);
      } catch (e) {
        if (isNetworkError(e)) {
          onFlociLost();
        } else {
          setDeployError(describeError(e));
          setDeploying(false);
          return;
        }
      }
    } else {
      await new Promise((r) => setTimeout(r, 700));
    }
    setFn((f) => ({
      ...f,
      code: draft,
      lastModified: new Date().toISOString(),
    }));
    setColdStart(true);
    setDeploying(false);
    setDeployMessage(`Successfully updated the function ${fn.name}.`);
  };

  const runTest = async () => {
    let event;
    try {
      event = JSON.parse(eventJson);
    } catch {
      setEventError(
        'There is an error in your JSON event. Correct it before testing.',
      );
      return;
    }
    setEventError(null);
    setRunning(true);
    let outcome = null;
    if (real) {
      try {
        outcome = await flociInvoke(fn, event);
      } catch (e) {
        if (isNetworkError(e)) {
          onFlociLost(); // fall through to the in-browser run below
        } else {
          outcome = {
            status: 'Failed',
            response: { errorType: e.name, errorMessage: e.message },
            logs: '',
            requestId: e.$metadata?.requestId || '',
            durationMs: 0,
            billedMs: 0,
            initMs: null,
            memoryMb: fn.memory,
            maxMemoryUsedMb: 0,
          };
        }
      }
    }
    if (!outcome)
      outcome = await invoke({ code: fn.code, event, fn, coldStart });
    setColdStart(false);
    setRanUndeployed(dirty);
    setResult(outcome);
    setRunning(false);
  };

  return (
    <SpaceBetween size="l">
      <div id="section-code">
        <Container
          header={
            <Header
              variant="h2"
              description="Edit your function's code. Changes take effect only after you deploy them."
              actions={
                <div id="section-deploy">
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      onClick={deploy}
                      loading={deploying}
                      disabled={!dirty}
                    >
                      Deploy
                    </Button>
                    <Button
                      variant="primary"
                      onClick={runTest}
                      loading={running}
                    >
                      Test
                    </Button>
                  </SpaceBetween>
                </div>
              }
            >
              Code source
            </Header>
          }
        >
          <SpaceBetween size="m">
            {deployError && (
              <Alert type="error" header="Deploy failed">
                {deployError}
              </Alert>
            )}
            {dirty ? (
              <StatusIndicator type="warning">
                Changes not deployed
              </StatusIndicator>
            ) : (
              deployMessage && (
                <StatusIndicator type="success">
                  {deployMessage}
                </StatusIndicator>
              )
            )}
            <CodeEditor
              value={draft}
              onChange={setDraft}
              fileName="index.mjs"
              ariaLabel="Function code"
            />
          </SpaceBetween>
        </Container>
      </div>

      <div id="section-test-event">
        <Container
          header={
            <Header
              variant="h2"
              description="A test event is the JSON input your function receives as the event parameter."
            >
              Test event
            </Header>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Event name">
              <Input
                value={eventName}
                onChange={(e) => setEventName(e.detail.value)}
                nativeInputAttributes={{ dir: 'ltr' }}
              />
            </FormField>
            <FormField label="Event JSON" errorText={eventError}>
              <CodeEditor
                value={eventJson}
                onChange={setEventJson}
                ariaLabel="Event JSON"
                small
              />
            </FormField>
          </SpaceBetween>
        </Container>
      </div>

      <div id="section-results">
        <ExecutionResults result={result} ranUndeployed={ranUndeployed} />
      </div>
    </SpaceBetween>
  );
}

function GeneralConfiguration({ fn, setFn, real, onFlociLost }) {
  const [editing, setEditing] = useState(false);
  const [memory, setMemory] = useState(String(fn.memory));
  const [timeout, setTimeoutValue] = useState(String(fn.timeout));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const save = async () => {
    const m = Number(memory);
    const t = Number(timeout);
    const next = {};
    if (
      !Number.isInteger(m) ||
      m < MEMORY_LIMITS.min ||
      m > MEMORY_LIMITS.max
    ) {
      next.memory = `Memory must be between ${MEMORY_LIMITS.min} MB and ${MEMORY_LIMITS.max} MB.`;
    }
    if (
      !Number.isInteger(t) ||
      t < TIMEOUT_LIMITS.min ||
      t > TIMEOUT_LIMITS.max
    ) {
      next.timeout = `Timeout must be between ${TIMEOUT_LIMITS.min} second and 15 minutes (${TIMEOUT_LIMITS.max} seconds).`;
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaveError(null);
    if (real) {
      setSaving(true);
      try {
        await flociUpdateConfiguration(fn, { memory: m, timeout: t });
      } catch (e) {
        if (isNetworkError(e)) {
          onFlociLost();
        } else {
          setSaveError(describeError(e));
          setSaving(false);
          return;
        }
      }
      setSaving(false);
    }
    setFn((f) => ({
      ...f,
      memory: m,
      timeout: t,
      lastModified: new Date().toISOString(),
    }));
    setEditing(false);
  };

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            actions={
              !editing && <Button onClick={() => setEditing(true)}>Edit</Button>
            }
          >
            General configuration
          </Header>
        }
      >
        {editing ? (
          <SpaceBetween size="l">
            <FormField
              label="Memory"
              description="Your function is allocated CPU proportional to the memory configured."
              constraintText="Set memory to between 128 MB and 10240 MB."
              errorText={errors.memory}
            >
              <Input
                type="number"
                value={memory}
                onChange={(e) => setMemory(e.detail.value)}
              />
            </FormField>
            <FormField
              label="Timeout (seconds)"
              description="The maximum time your function can run per invocation."
              constraintText="Set timeout to between 1 second and 900 seconds (15 minutes)."
              errorText={errors.timeout}
            >
              <Input
                type="number"
                value={timeout}
                onChange={(e) => setTimeoutValue(e.detail.value)}
              />
            </FormField>
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={save} loading={saving}>
                Save
              </Button>
            </SpaceBetween>
            {saveError && <Alert type="error">{saveError}</Alert>}
          </SpaceBetween>
        ) : (
          <KeyValuePairs
            columns={3}
            items={[
              { label: 'Description', value: '—' },
              { label: 'Memory', value: `${fn.memory} MB` },
              {
                label: 'Ephemeral storage',
                value: `${fn.ephemeralStorage} MB`,
              },
              { label: 'Timeout', value: formatTimeout(fn.timeout) },
              { label: 'SnapStart', value: 'None' },
              { label: 'Handler', value: fn.handler },
            ]}
          />
        )}
      </Container>
    </SpaceBetween>
  );
}

const eventsLabel = (events) =>
  events.map((e) => e.replace('s3:', '')).join(', ');

function TriggersSection({ fn, real, onAddTrigger, onDeleteTrigger }) {
  const [selected, setSelected] = useState([]);
  useEffect(() => setSelected([]), [fn.triggers]);
  return (
    <Table
      selectionType="single"
      selectedItems={selected}
      onSelectionChange={(e) => setSelected(e.detail.selectedItems)}
      trackBy={(t) =>
        t.id || `${t.bucket}-${t.events.join()}-${t.prefix}-${t.suffix}`
      }
      header={
        <Header
          variant="h2"
          counter={`(${fn.triggers.length})`}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button disabled>Edit</Button>
              <Button
                disabled={!selected.length}
                onClick={() => onDeleteTrigger(selected[0])}
              >
                Delete
              </Button>
              <Button disabled={!real} onClick={onAddTrigger}>
                Add trigger
              </Button>
            </SpaceBetween>
          }
        >
          Triggers
        </Header>
      }
      columnDefinitions={[
        {
          id: 'trigger',
          header: 'Trigger',
          cell: (t) => (
            <SpaceBetween size="xxxs">
              <Box fontWeight="bold">S3: {t.bucket}</Box>
              <Box variant="small" color="text-body-secondary">
                arn:aws:s3:::{t.bucket}
              </Box>
            </SpaceBetween>
          ),
        },
        {
          id: 'details',
          header: 'Details',
          cell: (t) => (
            <SpaceBetween size="xxxs">
              <span>Event types: {eventsLabel(t.events)}</span>
              {t.prefix && <span>Prefix: {t.prefix}</span>}
              {t.suffix && <span>Suffix: {t.suffix}</span>}
            </SpaceBetween>
          ),
        },
      ]}
      items={fn.triggers}
      empty={
        <Box textAlign="center" color="inherit">
          <Box variant="strong">No triggers</Box>
          <Box variant="p" color="inherit">
            {real
              ? 'Add a trigger to run this function automatically.'
              : 'Triggers need real mode: connect Floci on the guide page.'}
          </Box>
        </Box>
      }
    />
  );
}

function PermissionsSection({ fn, real, active, onFlociLost }) {
  const [statements, setStatements] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!active || !real) return;
    let cancelled = false;
    setError(null);
    flociGetPolicy(fn)
      .then((list) => !cancelled && setStatements(list))
      .catch((e) => {
        if (isNetworkError(e)) onFlociLost();
        if (!cancelled) setError(describeError(e));
      });
    return () => {
      cancelled = true;
    };
  }, [active, real, fn, onFlociLost]);

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            description="What the function itself may do: the role it runs as."
          >
            Execution role
          </Header>
        }
      >
        <KeyValuePairs
          columns={2}
          items={[
            {
              label: 'Role name',
              value: fn.roleName.replace('service-role/', ''),
            },
            { label: 'Role ARN', value: fn.roleArn },
            {
              label: 'Resource summary',
              value: `Amazon CloudWatch Logs: ${fn.logGroup}`,
            },
          ]}
        />
      </Container>

      <Table
        header={
          <Header
            variant="h2"
            counter={statements ? `(${statements.length})` : undefined}
            description="Who may invoke the function. Adding an S3 trigger adds a statement here that lets S3 invoke it."
          >
            Resource-based policy statements
          </Header>
        }
        loading={real && active && statements === null && !error}
        loadingText="Loading policy"
        columnDefinitions={[
          { id: 'sid', header: 'Statement ID', cell: (st) => st.sid },
          { id: 'principal', header: 'Principal', cell: (st) => st.principal },
          {
            id: 'conditions',
            header: 'Conditions',
            cell: (st) =>
              [
                st.sourceArn && `ArnLike: AWS:SourceArn = ${st.sourceArn}`,
                st.sourceAccount &&
                  `StringEquals: AWS:SourceAccount = ${st.sourceAccount}`,
              ]
                .filter(Boolean)
                .join('; ') || '-',
          },
          { id: 'action', header: 'Action', cell: (st) => st.action },
        ]}
        items={statements || []}
        empty={
          <Box color="inherit">
            {error ||
              (real
                ? 'No resource-based policy statements.'
                : 'Not available in simulation mode.')}
          </Box>
        }
      />
    </SpaceBetween>
  );
}

const ENV_KEY = /^[a-zA-Z][a-zA-Z0-9_]+$/;

function EnvironmentSection({ fn, setFn, real, onFlociLost }) {
  const vars = Object.entries(fn.environment || {}).map(([key, value]) => ({
    key,
    value,
  }));
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const startEdit = () => {
    setRows(vars.length ? vars : [{ key: '', value: '' }]);
    setError(null);
    setEditing(true);
  };
  const update = (i, field, value) =>
    setRows((prev) =>
      prev.map((r, j) => (j === i ? { ...r, [field]: value } : r)),
    );

  const save = async () => {
    const filled = rows.filter((r) => r.key.trim() || r.value);
    const bad = filled.find((r) => !ENV_KEY.test(r.key.trim()));
    if (bad) {
      setError(
        `"${bad.key}" isn't a valid key: keys start with a letter, are at least 2 characters, and contain only letters, numbers and underscores (_).`,
      );
      return;
    }
    const variables = Object.fromEntries(
      filled.map((r) => [r.key.trim(), r.value]),
    );
    setSaving(true);
    setError(null);
    try {
      if (real) await flociUpdateEnvironment(fn, variables);
      setFn((f) => ({
        ...f,
        environment: variables,
        lastModified: new Date().toISOString(),
      }));
      setEditing(false);
    } catch (e) {
      if (isNetworkError(e)) onFlociLost();
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <Container
        header={
          <Header
            variant="h2"
            description="Define key-value pairs your code can read with process.env."
          >
            Edit environment variables
          </Header>
        }
      >
        <SpaceBetween size="m">
          {rows.map((r, i) => (
            <div key={i} className="lambda-env-row">
              <FormField label={i === 0 ? 'Key' : undefined}>
                <Input
                  value={r.key}
                  onChange={(e) => update(i, 'key', e.detail.value)}
                  nativeInputAttributes={{ dir: 'ltr' }}
                />
              </FormField>
              <FormField label={i === 0 ? 'Value' : undefined}>
                <Input
                  value={r.value}
                  onChange={(e) => update(i, 'value', e.detail.value)}
                  nativeInputAttributes={{ dir: 'ltr' }}
                />
              </FormField>
              <Button
                onClick={() =>
                  setRows((prev) => prev.filter((_, j) => j !== i))
                }
              >
                Remove
              </Button>
            </div>
          ))}
          <Button
            onClick={() => setRows((prev) => [...prev, { key: '', value: '' }])}
          >
            Add environment variable
          </Button>
          {error && <Alert type="error">{error}</Alert>}
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={saving} onClick={save}>
              Save
            </Button>
          </SpaceBetween>
        </SpaceBetween>
      </Container>
    );
  }

  return (
    <Table
      header={
        <Header
          variant="h2"
          counter={`(${vars.length})`}
          description="Key-value pairs your code can read with process.env."
          actions={<Button onClick={startEdit}>Edit</Button>}
        >
          Environment variables
        </Header>
      }
      columnDefinitions={[
        { id: 'key', header: 'Key', cell: (v) => v.key },
        { id: 'value', header: 'Value', cell: (v) => v.value },
      ]}
      items={vars}
      empty={<Box color="inherit">No environment variables.</Box>}
    />
  );
}

const CONFIG_SECTIONS = [
  { id: 'general', label: 'General configuration' },
  { id: 'triggers', label: 'Triggers' },
  { id: 'permissions', label: 'Permissions' },
  { id: 'environment', label: 'Environment variables' },
];

function ConfigurationTab({
  fn,
  setFn,
  real,
  onFlociLost,
  active,
  section,
  onSection,
  onAddTrigger,
  onDeleteTrigger,
}) {
  return (
    <div className="lambda-config-layout">
      <nav className="lambda-config-nav" aria-label="Configuration">
        {CONFIG_SECTIONS.map((sec) => (
          <button
            key={sec.id}
            type="button"
            className={sec.id === section ? 'active' : undefined}
            onClick={() => onSection(sec.id)}
          >
            {sec.label}
          </button>
        ))}
      </nav>
      <div className="lambda-config-content">
        {section === 'general' && (
          <GeneralConfiguration
            fn={fn}
            setFn={setFn}
            real={real}
            onFlociLost={onFlociLost}
          />
        )}
        {section === 'triggers' && (
          <TriggersSection
            fn={fn}
            real={real}
            onAddTrigger={onAddTrigger}
            onDeleteTrigger={onDeleteTrigger}
          />
        )}
        {section === 'permissions' && (
          <PermissionsSection
            fn={fn}
            real={real}
            active={active}
            onFlociLost={onFlociLost}
          />
        )}
        {section === 'environment' && (
          <EnvironmentSection
            fn={fn}
            setFn={setFn}
            real={real}
            onFlociLost={onFlociLost}
          />
        )}
      </div>
    </div>
  );
}

export default function FunctionView({
  fn,
  setFn,
  onCreateAnother,
  onDeleteFunction = () => undefined,
  real = false,
  onFlociLost = () => undefined,
}) {
  const [bannerVisible, setBannerVisible] = useState(true);
  const [activeTab, setActiveTab] = useState('code');
  const [addingTrigger, setAddingTrigger] = useState(false);
  const [triggerBanner, setTriggerBanner] = useState(null);
  const [configSection, setConfigSection] = useState('general');
  const [deleteTrigger, setDeleteTrigger] = useState(null);
  const [deletingTrigger, setDeletingTrigger] = useState(false);
  const [deleteTriggerError, setDeleteTriggerError] = useState(null);

  const showTriggers = () => {
    setActiveTab('configuration');
    setConfigSection('triggers');
  };

  const confirmDeleteTrigger = async () => {
    setDeletingTrigger(true);
    setDeleteTriggerError(null);
    try {
      if (real) await flociRemoveS3Trigger(fn, deleteTrigger);
      setFn((f) => ({
        ...f,
        triggers: f.triggers.filter((t) => t !== deleteTrigger),
      }));
      setDeleteTrigger(null);
    } catch (e) {
      if (isNetworkError(e)) onFlociLost();
      setDeleteTriggerError(describeError(e));
    } finally {
      setDeletingTrigger(false);
    }
  };

  const handleTriggerAdded = (trigger) => {
    setFn((f) => ({ ...f, triggers: [...f.triggers, trigger] }));
    setAddingTrigger(false);
    setTriggerBanner(trigger.bucket);
    reportActivity({
      kind: 'trigger-added',
      functionName: fn.name,
      bucket: trigger.bucket,
      region: fn.region,
      logGroup: fn.logGroup,
      prefix: trigger.prefix,
      suffix: trigger.suffix,
    });
  };

  // Monitor is only meaningful for a real function (its real logs).
  const showMonitor = Boolean(fn.flociSynced);

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onCreateAnother}>Create another function</Button>
              <ButtonDropdown
                items={[
                  {
                    id: 'publish',
                    text: 'Publish new version',
                    disabled: true,
                    disabledReason: 'Not available in this guide',
                  },
                  {
                    id: 'alias',
                    text: 'Create alias',
                    disabled: true,
                    disabledReason: 'Not available in this guide',
                  },
                  { id: 'delete', text: 'Delete function' },
                ]}
                onItemClick={(e) => {
                  if (e.detail.id === 'delete') onDeleteFunction(fn.name);
                }}
              >
                Actions
              </ButtonDropdown>
            </SpaceBetween>
          }
        >
          {fn.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        {bannerVisible && (
          <Alert
            type="success"
            dismissible
            onDismiss={() => setBannerVisible(false)}
          >
            Successfully created the function {fn.name}. You can now change its
            code and configuration. To invoke your function with a test event,
            choose &quot;Test&quot;.
          </Alert>
        )}

        {triggerBanner && (
          <Alert
            type="success"
            dismissible
            onDismiss={() => setTriggerBanner(null)}
          >
            The trigger {triggerBanner} was successfully added to function{' '}
            {fn.name}. The function is now receiving events from the trigger.
          </Alert>
        )}

        <div id="section-overview">
          <Overview
            fn={fn}
            real={real}
            onAddTrigger={() => setAddingTrigger(true)}
            onShowTriggers={showTriggers}
          />
        </div>

        {real && (
          <AddTriggerModal
            fn={fn}
            visible={addingTrigger}
            onDismiss={() => setAddingTrigger(false)}
            onAdded={handleTriggerAdded}
            onFlociLost={onFlociLost}
          />
        )}

        <div>
          <Tabs
            activeTabId={activeTab}
            onChange={(e) => setActiveTab(e.detail.activeTabId)}
            tabs={[
              { id: 'code', label: 'Code' },
              ...(showMonitor ? [{ id: 'monitor', label: 'Monitor' }] : []),
              { id: 'configuration', label: 'Configuration' },
            ]}
          />
          {/* Both panels stay mounted (just hidden), so unsaved code, the
              test event and the last results survive switching tabs. */}
          <div hidden={activeTab !== 'code'}>
            <CodeTab
              fn={fn}
              setFn={setFn}
              real={real}
              onFlociLost={onFlociLost}
            />
          </div>
          {showMonitor && (
            <div hidden={activeTab !== 'monitor'}>
              <MonitorTab
                fn={fn}
                active={activeTab === 'monitor'}
                onFlociLost={onFlociLost}
              />
            </div>
          )}
          <div hidden={activeTab !== 'configuration'}>
            <ConfigurationTab
              fn={fn}
              setFn={setFn}
              real={real}
              onFlociLost={onFlociLost}
              active={activeTab === 'configuration'}
              section={configSection}
              onSection={setConfigSection}
              onAddTrigger={() => setAddingTrigger(true)}
              onDeleteTrigger={(t) => {
                setDeleteTriggerError(null);
                setDeleteTrigger(t);
              }}
            />
          </div>
        </div>

        <DeleteTriggerModal
          trigger={deleteTrigger}
          onDismiss={() => setDeleteTrigger(null)}
          onConfirm={confirmDeleteTrigger}
          busy={deletingTrigger}
          error={deleteTriggerError}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}
