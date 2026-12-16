import React, { useCallback, useEffect, useRef, useState } from 'react';
import AppLayout from '@cloudscape-design/components/app-layout';
import TopNavigation from '@cloudscape-design/components/top-navigation';
import SideNavigation from '@cloudscape-design/components/side-navigation';
import BreadcrumbGroup from '@cloudscape-design/components/breadcrumb-group';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import Flashbar from '@cloudscape-design/components/flashbar';

import NameAndTags from './sections/NameAndTags';
import AmiSelection from './sections/AmiSelection';
import InstanceType from './sections/InstanceType';
import KeyPair from './sections/KeyPair';
import NetworkSettings from './sections/NetworkSettings';
import Storage from './sections/Storage';
import AdvancedDetails from './sections/AdvancedDetails';
import SummaryPanel from './sections/SummaryPanel';
import SuccessView from './sections/SuccessView';
import TutorialOverlay from './TutorialOverlay';
import { mockLaunchInstance } from './mockLaunch';
import InstancesList from './sections/InstancesList';
import InstanceDetail from './sections/InstanceDetail';
import ConnectView from './sections/ConnectView';
import {
  TerminateModal,
  ModifyRoleModal,
  CreateKeyPairModal,
} from './sections/Ec2Modals';
import { AMIS } from './data';
import { loadGuideState, saveGuideState } from '../../_shared/guide-storage';
import { IN_LAB } from '../../_shared/embed-mode';
import {
  subscribeToFlociStatus,
  reportActivity,
  reportFlociLost,
  isNetworkError,
  describeError,
  amiAvailableInFloci,
  flociLaunch,
  flociListInstances,
  flociLoadInstance,
  flociSetInstanceState,
  flociModifyIamRole,
  flociListInstanceProfiles,
  flociListKeyPairs,
  flociCreateKeyPair,
} from './floci';

const initialState = {
  name: '',
  tags: [],
  amiKey: 'amazon-linux',
  instanceType: 't2.micro',
  keyPairMode: 'existing',
  keyPair: 'my-dev-keypair',
  vpc: 'vpc-0a1b2c3d4e5f60001',
  subnet: '',
  autoAssignIp: 'enable',
  securityGroupMode: 'create',
  securityGroupName: 'launch-wizard-1',
  securityGroupDescription: 'launch-wizard-1 created by EC2 mock console',
  allowSsh: true,
  sshSource: 'My IP',
  volumes: [{ device: '/dev/xvda', size: '8', type: 'gp3', root: true }],
  iamRole: 'None',
  metadataVersion: 'v2-only',
  shutdownBehavior: 'stop',
  terminationProtection: false,
  userData: '',
  numberOfInstances: 1,
};

// Simulation mode remembers launched instances in this browser; real mode
// reads them from Floci.
const SIM_KEY = 'ec2';
const loadSimInstances = () =>
  loadGuideState(SIM_KEY, { instances: [] }).instances;

// Where the guide opens: the launch wizard (with its tour), or — in a lab, or
// when there are instances already — the Instances list.
const initialView = () =>
  IN_LAB || loadSimInstances().length ? 'instances' : 'launch';

const downloadText = (fileName, text) => {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/x-pem-file' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

export default function App() {
  const [state, setState] = useState(initialState);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  // 'instances' | 'launch' | 'success' | 'instance' | 'connect'
  const [view, setView] = useState(initialView);
  const [current, setCurrent] = useState(null); // the open instance
  // The guided walkthrough opens automatically on the launch wizard — this
  // embed *is* the lesson, so students land straight in the tutorial.
  const [tutorialActive, setTutorialActive] = useState(
    !IN_LAB && initialView() === 'launch',
  );
  const [tutorialKey, setTutorialKey] = useState(0);

  // ---- real mode (see floci.js) ----
  const [realMode, setRealMode] = useState(false);
  useEffect(() => subscribeToFlociStatus(setRealMode), []);
  const loseFloci = useCallback(() => {
    setRealMode(false);
    reportFlociLost();
  }, []);

  const [flash, setFlash] = useState([]);
  const notify = useCallback((type, content) => {
    const id = `${Date.now()}-${Math.random()}`;
    setFlash((prev) => [...prev, { id, type, content }]);
    if (type === 'success') {
      setTimeout(
        () => setFlash((prev) => prev.filter((f) => f.id !== id)),
        6000,
      );
    }
  }, []);

  // ---- instances: this browser (simulation) or Floci ----
  const [simInstances, setSimInstances] = useState(loadSimInstances);
  useEffect(
    () => saveGuideState(SIM_KEY, { instances: simInstances }),
    [simInstances],
  );
  const [realInstances, setRealInstances] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const instances = realMode ? realInstances : simInstances;

  const [keyPairs, setKeyPairs] = useState([]);
  const [instanceProfiles, setInstanceProfiles] = useState([]);

  const refreshInstances = useCallback(async () => {
    if (!realMode) return;
    setListLoading(true);
    setListError(null);
    try {
      setRealInstances(await flociListInstances());
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      else setListError(describeError(e));
    } finally {
      setListLoading(false);
    }
  }, [realMode, loseFloci]);

  // What the launch wizard offers in real mode: real key pairs and profiles.
  const refreshWizardOptions = useCallback(async () => {
    try {
      const [keys, profiles] = await Promise.all([
        flociListKeyPairs(),
        flociListInstanceProfiles(),
      ]);
      setKeyPairs(keys);
      setInstanceProfiles(profiles);
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
    }
  }, [loseFloci]);

  const firstModeRun = useRef(true);
  useEffect(() => {
    if (firstModeRun.current) {
      firstModeRun.current = false;
      return;
    }
    setCurrent(null);
    if (realMode) {
      refreshInstances();
      refreshWizardOptions();
      setState((s) => ({ ...s, keyPairMode: 'proceed-without', keyPair: '' }));
    } else {
      setState(initialState);
    }
    setView((v) => (v === 'launch' ? v : 'instances'));
    // Only react to the mode changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [realMode]);

  // Real instances change state on their own (pending → running): keep the
  // list and the open instance fresh while they're on screen.
  useEffect(() => {
    if (!realMode || (view !== 'instances' && view !== 'instance'))
      return undefined;
    const busy = (i) =>
      ['pending', 'stopping', 'shutting-down'].includes(i?.state);
    const needsPoll =
      view === 'instances' ? instances.some(busy) : busy(current);
    if (!needsPoll) return undefined;
    const t = setTimeout(async () => {
      if (view === 'instances') refreshInstances();
      else {
        try {
          setCurrent(await flociLoadInstance(current.id));
        } catch {
          // Next poll, or the student refreshes.
        }
      }
    }, 2500);
    return () => clearTimeout(t);
  }, [realMode, view, instances, current, refreshInstances]);

  // This app lives inside an <iframe> on the course page. Modals/panels here
  // are portaled to this document's own body and positioned relative to the
  // iframe's viewport — but if the outer page hasn't scrolled the iframe
  // fully into view yet, that can land below the fold. Same-origin iframes
  // can reach their own <iframe> element via window.frameElement, so we ask
  // the outer page to scroll it into view whenever the tutorial opens.
  //
  // A plain scrollIntoView({block: 'start'}) would align the iframe's top
  // edge with the outer viewport's top edge — but the course page has its
  // own sticky header there, which would then cover the AWS top nav (and
  // the Help button in it). So instead we compute the scroll position
  // ourselves, landing just below that sticky header.
  const scrollEmbedIntoView = () => {
    if (IN_LAB || typeof window === 'undefined' || !window.frameElement) return;
    try {
      const parentWindow = window.parent;
      const parentDocument = parentWindow.document;
      const headerHeight =
        parentDocument.querySelector('header')?.getBoundingClientRect()
          .height ?? 0;
      const rect = window.frameElement.getBoundingClientRect();
      const targetY = parentWindow.scrollY + rect.top - headerHeight - 8;
      parentWindow.scrollTo({ top: Math.max(targetY, 0), behavior: 'smooth' });
    } catch (e) {
      // Cross-origin or otherwise inaccessible — fall back to a plain scrollIntoView.
      window.frameElement.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  };

  useEffect(() => {
    scrollEmbedIntoView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openTutorial = () => {
    setTutorialKey((k) => k + 1);
    setTutorialActive(true);
    scrollEmbedIntoView();
  };

  const closeTutorial = () => {
    setTutorialActive(false);
  };

  const goToInstances = () => {
    setResult(null);
    setCurrent(null);
    setView('instances');
    refreshInstances();
  };

  const startLaunch = () => {
    setState(
      realMode
        ? { ...initialState, keyPairMode: 'proceed-without', keyPair: '' }
        : initialState,
    );
    setError(null);
    setView('launch');
    if (realMode) refreshWizardOptions();
  };

  const openInstance = async (instanceOrId) => {
    const id =
      typeof instanceOrId === 'string' ? instanceOrId : instanceOrId.id;
    if (!realMode) {
      const sim = simInstances.find((i) => i.id === id);
      if (sim) {
        setCurrent(sim);
        setView('instance');
      }
      return;
    }
    try {
      setCurrent(await flociLoadInstance(id));
      setView('instance');
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      notify('error', describeError(e));
    }
  };

  const handleLaunch = async () => {
    setLaunching(true);
    setError(null);
    try {
      if (realMode) {
        if (!amiAvailableInFloci(state.amiKey)) {
          throw new Error(
            'This AMI is not available in this guide. Choose Amazon Linux, Ubuntu, Debian, Red Hat or SUSE.',
          );
        }
        const real = await flociLaunch(state);
        const ami = AMIS.find((a) => a.key === state.amiKey);
        setResult({
          requestId: real.requestId,
          instanceIds: real.instanceIds,
          amiName: ami?.name || state.amiKey,
          instanceType: state.instanceType,
          launchedAt: new Date().toISOString(),
        });
        reportActivity({
          kind: 'instance-launched',
          instanceIds: real.instanceIds,
          name: state.name,
          role: state.iamRole !== 'None' ? state.iamRole : '',
        });
      } else {
        // Simulation: a client-side launch, remembered in this browser.
        const data = await mockLaunchInstance(state);
        setResult(data);
        setSimInstances((prev) => [
          ...data.instanceIds.map((id) => ({
            id,
            name: state.name,
            state: 'running',
            type: data.instanceType,
            imageId: AMIS.find((a) => a.key === state.amiKey)?.id || '-',
            az: 'us-east-1a',
            privateIp:
              '172.31.' +
              Math.floor(Math.random() * 250) +
              '.' +
              Math.floor(Math.random() * 250),
            publicIp:
              state.autoAssignIp === 'enable'
                ? '54.' +
                  Math.floor(Math.random() * 250) +
                  '.' +
                  Math.floor(Math.random() * 250) +
                  '.' +
                  Math.floor(Math.random() * 250)
                : '-',
            keyName: state.keyPairMode === 'existing' ? state.keyPair : '-',
            launchedAt: data.launchedAt,
            iamProfile: state.iamRole !== 'None' ? state.iamRole : '',
            securityGroups: [
              {
                id: 'sg-' + Math.random().toString(16).slice(2, 10),
                name: state.securityGroupName,
              },
            ],
            inboundRules: state.allowSsh
              ? [
                  {
                    group: state.securityGroupName,
                    protocol: 'TCP',
                    ports: '22',
                    source: state.sshSource,
                  },
                ]
              : [],
            imdsTokens:
              state.metadataVersion === 'v1-and-v2' ? 'optional' : 'required',
          })),
          ...prev,
        ]);
      }
      setView('success');
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      setError(describeError(e));
    } finally {
      setLaunching(false);
    }
  };

  const handleBack = () => {
    setResult(null);
    startLaunch();
  };

  // ---- instance actions ----
  const [terminating, setTerminating] = useState(null);
  const [modifyingRole, setModifyingRole] = useState(null);
  const [creatingKeyPair, setCreatingKeyPair] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState(null);

  const STATE_LABELS = {
    start: 'Starting',
    stop: 'Stopping',
    reboot: 'Rebooting',
    terminate: 'Terminating',
  };
  const NEXT_SIM_STATE = {
    start: 'running',
    stop: 'stopped',
    reboot: 'running',
    terminate: 'terminated',
  };

  const changeState = async (instance, action) => {
    if (action === 'terminate' && !terminating) {
      setModalError(null);
      setTerminating(instance);
      return;
    }
    try {
      if (realMode) {
        await flociSetInstanceState(instance.id, action);
        await refreshInstances();
        if (current?.id === instance.id)
          setCurrent(await flociLoadInstance(instance.id));
      } else {
        const update = (i) =>
          i.id === instance.id ? { ...i, state: NEXT_SIM_STATE[action] } : i;
        setSimInstances((prev) => prev.map(update));
        if (current?.id === instance.id) setCurrent((c) => update(c));
      }
      notify('success', `${STATE_LABELS[action]} ${instance.id}`);
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      notify('error', describeError(e));
    }
  };

  const confirmTerminate = async () => {
    setModalBusy(true);
    setModalError(null);
    const instance = terminating;
    try {
      await changeState(instance, 'terminate');
      setTerminating(null);
    } catch (e) {
      setModalError(describeError(e));
    } finally {
      setModalBusy(false);
    }
  };

  const openModifyRole = async (instance) => {
    setModalError(null);
    await refreshWizardOptions();
    setModifyingRole(instance);
  };

  const confirmModifyRole = async (profile) => {
    setModalBusy(true);
    setModalError(null);
    try {
      await flociModifyIamRole(modifyingRole.id, profile);
      notify(
        'success',
        profile
          ? `Successfully attached ${profile} to instance ${modifyingRole.id}`
          : `Successfully detached the IAM role from instance ${modifyingRole.id}`,
      );
      if (current?.id === modifyingRole.id)
        setCurrent(await flociLoadInstance(modifyingRole.id));
      setModifyingRole(null);
      refreshInstances();
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      setModalError(describeError(e));
    } finally {
      setModalBusy(false);
    }
  };

  const confirmCreateKeyPair = async (name) => {
    setModalBusy(true);
    setModalError(null);
    try {
      const key = await flociCreateKeyPair(name);
      downloadText(`${key.name}.pem`, key.material);
      setKeyPairs((prev) => [...prev, key.name].sort());
      setState((s) => ({ ...s, keyPairMode: 'existing', keyPair: key.name }));
      setCreatingKeyPair(false);
      notify(
        'success',
        `Successfully created key pair ${key.name} — its private key was downloaded.`,
      );
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      setModalError(describeError(e));
    } finally {
      setModalBusy(false);
    }
  };

  const followLink = (e) => {
    e.preventDefault();
    if (e.detail.href === '#/instances') goToInstances();
    if (e.detail.href === '#/instance' && current) setView('instance');
  };

  const breadcrumbItems = [
    { text: 'EC2', href: '#/instances' },
    { text: 'Instances', href: '#/instances' },
    ...(view === 'launch' || view === 'success'
      ? [{ text: 'Launch an instance', href: '#' }]
      : []),
    ...(current && (view === 'instance' || view === 'connect')
      ? [{ text: current.id, href: '#/instance' }]
      : []),
    ...(view === 'connect' ? [{ text: 'Connect to instance', href: '#' }] : []),
  ];

  let content;
  if (view === 'instances') {
    content = (
      <InstancesList
        instances={instances}
        loading={listLoading}
        error={listError}
        real={realMode}
        onOpen={openInstance}
        onLaunch={startLaunch}
        onRefresh={refreshInstances}
        onConnect={(i) => {
          setCurrent(i);
          setView('connect');
        }}
        onState={changeState}
        onModifyRole={openModifyRole}
      />
    );
  } else if (view === 'success' && result) {
    content = (
      <SuccessView
        result={result}
        onBack={handleBack}
        onViewInstances={goToInstances}
        onOpenInstance={openInstance}
      />
    );
  } else if (view === 'instance' && current) {
    content = (
      <InstanceDetail
        instance={current}
        real={realMode}
        onRefresh={() => openInstance(current.id)}
        onConnect={() => setView('connect')}
        onState={(action) => changeState(current, action)}
        onModifyRole={() => openModifyRole(current)}
      />
    );
  } else if (view === 'connect' && current) {
    content = (
      <ConnectView
        instance={current}
        real={realMode}
        onCancel={() => setView('instance')}
        onFlociLost={loseFloci}
      />
    );
  } else {
    content = (
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Configuration required for this instance is broken up into multiple categories."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={goToInstances}>Cancel</Button>
              </SpaceBetween>
            }
          >
            Launch an instance
          </Header>
        }
      >
        <div className="launch-grid">
          <div className="launch-main">
            <SpaceBetween size="l">
              <div id="section-name-and-tags">
                <NameAndTags state={state} setState={setState} />
              </div>
              <div id="section-ami">
                <AmiSelection state={state} setState={setState} />
              </div>
              <div id="section-instance-type">
                <InstanceType state={state} setState={setState} />
              </div>
              <div id="section-key-pair">
                <KeyPair
                  state={state}
                  setState={setState}
                  real={realMode}
                  keyPairs={keyPairs}
                  onCreateKeyPair={() => {
                    setModalError(null);
                    setCreatingKeyPair(true);
                  }}
                />
              </div>
              <div id="section-network-settings">
                <NetworkSettings state={state} setState={setState} />
              </div>
              <div id="section-storage">
                <Storage state={state} setState={setState} />
              </div>
              <div id="section-advanced-details">
                <AdvancedDetails
                  state={state}
                  setState={setState}
                  real={realMode}
                  instanceProfiles={instanceProfiles}
                />
              </div>
            </SpaceBetween>
          </div>
          <div id="section-summary" className="launch-summary">
            <SummaryPanel
              state={state}
              setState={setState}
              onLaunch={handleLaunch}
              launching={launching}
              error={error}
            />
          </div>
        </div>
      </ContentLayout>
    );
  }

  return (
    <>
      <div id="top-nav">
        <TopNavigation
          identity={{ href: '#', title: 'AWS' }}
          utilities={[
            { type: 'button', text: 'N. Virginia', iconName: 'multiscreen' },
            {
              type: 'button',
              text: 'Help',
              iconName: 'status-info',
              variant: 'primary-button',
              onClick: openTutorial,
            },
            { type: 'button', iconName: 'notification' },
            { type: 'button', iconName: 'settings' },
            {
              type: 'menu-dropdown',
              text: 'student@flipthescript.dev',
              iconName: 'user-profile',
              items: [{ id: 'signout', text: 'Sign out' }],
            },
          ]}
          i18nStrings={{
            overflowMenuTriggerText: 'More',
            overflowMenuTitleText: 'All',
          }}
        />
      </div>
      <AppLayout
        headerSelector="#top-nav"
        navigation={
          <SideNavigation
            header={{ text: 'EC2', href: '#/instances' }}
            activeHref="#/instances"
            onFollow={followLink}
            items={[
              { type: 'link', text: 'EC2 Dashboard', href: '#' },
              {
                type: 'section',
                text: 'Instances',
                items: [
                  { type: 'link', text: 'Instances', href: '#/instances' },
                  { type: 'link', text: 'Instance Types', href: '#' },
                  { type: 'link', text: 'Launch Templates', href: '#' },
                  { type: 'link', text: 'Spot Requests', href: '#' },
                ],
              },
              {
                type: 'section',
                text: 'Images',
                items: [{ type: 'link', text: 'AMIs', href: '#' }],
              },
              {
                type: 'section',
                text: 'Network & Security',
                items: [
                  { type: 'link', text: 'Security Groups', href: '#' },
                  { type: 'link', text: 'Key Pairs', href: '#' },
                ],
              },
            ]}
          />
        }
        breadcrumbs={
          <BreadcrumbGroup items={breadcrumbItems} onFollow={followLink} />
        }
        notifications={
          <Flashbar
            items={flash.map((f) => ({
              ...f,
              dismissible: true,
              onDismiss: () =>
                setFlash((prev) => prev.filter((x) => x.id !== f.id)),
            }))}
          />
        }
        toolsHide={true}
        content={content}
      />
      <TerminateModal
        instance={terminating}
        onDismiss={() => setTerminating(null)}
        onConfirm={confirmTerminate}
        busy={modalBusy}
        error={modalError}
      />
      <ModifyRoleModal
        instance={modifyingRole}
        profiles={instanceProfiles}
        onDismiss={() => setModifyingRole(null)}
        onConfirm={confirmModifyRole}
        busy={modalBusy}
        error={modalError}
      />
      <CreateKeyPairModal
        visible={creatingKeyPair}
        onDismiss={() => setCreatingKeyPair(false)}
        onConfirm={confirmCreateKeyPair}
        busy={modalBusy}
        error={modalError}
      />
      {tutorialActive && view === 'launch' && (
        <TutorialOverlay key={tutorialKey} onExit={closeTutorial} />
      )}
    </>
  );
}
