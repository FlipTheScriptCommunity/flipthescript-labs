import React, { useCallback, useEffect, useRef, useState } from 'react';
import AppLayout from '@cloudscape-design/components/app-layout';
import TopNavigation from '@cloudscape-design/components/top-navigation';
import SideNavigation from '@cloudscape-design/components/side-navigation';
import BreadcrumbGroup from '@cloudscape-design/components/breadcrumb-group';
import Flashbar from '@cloudscape-design/components/flashbar';

import CreateFunction from './sections/CreateFunction';
import FunctionView from './sections/FunctionView';
import FunctionsList from './sections/FunctionsList';
import { DeleteFunctionModal } from './sections/LambdaModals';
import { loadGuideState, saveGuideState } from '../../_shared/guide-storage';
import { IN_LAB } from '../../_shared/embed-mode';
import TutorialOverlay from './TutorialOverlay';
import { EXISTING_ROLES, REGION } from './data';
import { mockCreateFunction, validateFunctionName } from './mockCreateFunction';
import {
  subscribeToFlociStatus,
  flociCreateFunction,
  flociListFunctions,
  flociLoadFunction,
  flociDeleteFunction,
  flociRoleArn,
  reportActivity,
  reportFlociLost,
  isNetworkError,
  describeError,
} from './floci';

// Simulation mode remembers functions (code included) in this browser, so a
// refresh doesn't wipe them. Real mode reads them from Floci.
const SIM_KEY = 'lambda';
const loadSimFunctions = () =>
  loadGuideState(SIM_KEY, { functions: [] }).functions;

const initialState = {
  name: '',
  runtime: 'nodejs22.x',
  architecture: 'x86_64',
  roleMode: 'create',
  existingRole: EXISTING_ROLES[0],
  functionUrl: false,
  functionUrlAuth: 'AWS_IAM',
};

export default function App() {
  const [state, setState] = useState(initialState);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [fn, setFn] = useState(null);
  // 'list' | 'create' | 'function' — like the real console, land on the
  // function list, unless there are none yet: then go straight to the
  // guided "Create function".
  const [view, setView] = useState(() =>
    loadSimFunctions().length ? 'list' : 'create',
  );

  // Optional real mode (see floci.js): the guide page — outside this iframe —
  // owns the Floci connection and tells us when it's on.
  const [realMode, setRealMode] = useState(false);
  useEffect(() => subscribeToFlociStatus(setRealMode), []);

  // A real call failed at the network level: Floci went away mid-guide. Drop
  // back to simulation and let the page tell the student.
  const loseFloci = useCallback(() => {
    setRealMode(false);
    reportFlociLost();
  }, []);

  // ---- the function list: from this browser (simulation) or from Floci ----
  const [simFunctions, setSimFunctions] = useState(loadSimFunctions);
  useEffect(
    () => saveGuideState(SIM_KEY, { functions: simFunctions }),
    [simFunctions],
  );
  // Keep the stored copy of an open simulated function up to date as the
  // student edits, deploys or reconfigures it.
  useEffect(() => {
    if (!fn || fn.flociSynced) return;
    setSimFunctions((list) =>
      list.some((f) => f.name === fn.name)
        ? list.map((f) => (f.name === fn.name ? fn : f))
        : list,
    );
  }, [fn]);
  const [realFunctions, setRealFunctions] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const functions = realMode
    ? realFunctions
    : simFunctions.map((f) => ({
        name: f.name,
        runtimeLabel: f.runtime.label,
        lastModified: f.lastModified,
      }));

  const refreshRealFunctions = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      const list = await flociListFunctions(REGION);
      setRealFunctions(list);
      return list;
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      else setListError(describeError(e));
      return [];
    } finally {
      setListLoading(false);
    }
  }, [loseFloci]);

  // Switching between simulation and real mode switches which account the
  // console shows, so go back to the function list. An untouched "Create
  // function" form is left alone unless there are functions to show instead.
  const formPristine = useRef(true);
  formPristine.current = state === initialState;
  const firstModeRun = useRef(true);
  useEffect(() => {
    if (firstModeRun.current) {
      firstModeRun.current = false;
      return;
    }
    setFn(null);
    if (realMode) {
      setView((v) => (v === 'create' ? v : 'list'));
      refreshRealFunctions().then((list) => {
        if (list.length) {
          setView((v) => (v === 'create' && formPristine.current ? 'list' : v));
        }
      });
    } else {
      setView((v) =>
        v === 'create' ? v : simFunctions.length ? 'list' : 'create',
      );
    }
    // Only react to the mode changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [realMode]);

  // Confirmation banners, like the real console's.
  const [flash, setFlash] = useState([]);
  const notify = useCallback((type, content) => {
    const id = `${Date.now()}-${Math.random()}`;
    setFlash((prev) => [...prev, { id, type, content }]);
    if (type === 'success') {
      setTimeout(
        () => setFlash((prev) => prev.filter((f) => f.id !== id)),
        5000,
      );
    }
  }, []);

  // "Delete function" (from the list's Actions or the function's Actions).
  const [deleteName, setDeleteName] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const requestDelete = (name) => {
    setDeleteError(null);
    setDeleteName(name);
  };
  const confirmDelete = async () => {
    const name = deleteName;
    setDeleting(true);
    setDeleteError(null);
    try {
      if (realMode) {
        await flociDeleteFunction({ name, region: REGION });
        setRealFunctions((prev) => prev.filter((f) => f.name !== name));
      } else {
        setSimFunctions((prev) => prev.filter((f) => f.name !== name));
      }
      setDeleteName(null);
      notify('success', `Successfully deleted function ${name}.`);
      if (fn?.name === name) {
        setFn(null);
        setView('list');
      }
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      setDeleteError(describeError(e));
    } finally {
      setDeleting(false);
    }
  };

  const goToList = () => {
    setFn(null);
    setView('list');
    if (realMode) refreshRealFunctions();
  };

  const openFunction = async (summary) => {
    if (!realMode) {
      const stored = simFunctions.find((f) => f.name === summary.name);
      if (stored) {
        setFn({ triggers: [], ...stored });
        setView('function');
      }
      return;
    }
    setListLoading(true);
    setListError(null);
    try {
      setFn(await flociLoadFunction(REGION, summary.name));
      setView('function');
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      else setListError(describeError(e));
    } finally {
      setListLoading(false);
    }
  };

  // Two screens ("Create function" and the function page), each with its own
  // walkthrough that opens automatically the first time the screen is shown —
  // this embed *is* the lab, so students land straight in the tutorial.
  const screen = view;
  const [tutorialActive, setTutorialActive] = useState(!IN_LAB);
  const [tutorialSection, setTutorialSection] = useState('create');
  const [tutorialKey, setTutorialKey] = useState(0);
  const [functionTutorialShown, setFunctionTutorialShown] = useState(false);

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
    } catch {
      // Cross-origin or otherwise inaccessible — fall back to a plain scrollIntoView.
      window.frameElement.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  };

  useEffect(() => {
    scrollEmbedIntoView();
  }, []);

  useEffect(() => {
    if (screen === 'function' && !functionTutorialShown && !IN_LAB) {
      setFunctionTutorialShown(true);
      setTutorialSection('function');
      setTutorialKey((k) => k + 1);
      setTutorialActive(true);
      scrollEmbedIntoView();
    } else if (screen !== tutorialSection) {
      setTutorialActive(false);
    }
    // Only react to screen changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  // In-console navigation (breadcrumbs and the side nav).
  const followLink = (e) => {
    e.preventDefault();
    if (e.detail.href === '#/functions') goToList();
  };

  const openTutorial = () => {
    // The walkthroughs cover the two guided screens; the list has none.
    if (screen === 'list') return;
    setTutorialSection(screen);
    setTutorialKey((k) => k + 1);
    setTutorialActive(true);
    scrollEmbedIntoView();
  };

  const handleCreate = async () => {
    const nameError = validateFunctionName(state.name);
    setErrors({ name: nameError });
    setError(null);
    if (nameError) return;
    // In real mode Lambda itself rejects a duplicate name; in simulation the
    // console has to.
    if (!realMode && simFunctions.some((f) => f.name === state.name)) {
      setError(`Function already exist: ${state.name}`);
      return;
    }
    setCreating(true);
    try {
      // The mock runs first either way: it's the console's own validation.
      let created = await mockCreateFunction(state);
      if (realMode) {
        try {
          const real = await flociCreateFunction(created);
          created = {
            ...created,
            arn: real.arn,
            roleArn: flociRoleArn(created.roleName),
            flociSynced: true,
          };
          reportActivity({
            kind: 'function-created',
            name: created.name,
            region: created.region,
          });
        } catch (e) {
          if (!isNetworkError(e)) {
            // A real Lambda error (e.g. ResourceConflictException: the
            // function already exists) — show it like the console would.
            setError(describeError(e));
            return;
          }
          loseFloci();
        }
      }
      created = { ...created, triggers: [] };
      if (created.flociSynced) {
        setRealFunctions((prev) => [
          ...prev,
          {
            name: created.name,
            runtimeLabel: created.runtime.label,
            lastModified: created.lastModified,
          },
        ]);
      } else {
        setSimFunctions((prev) => [...prev, created]);
      }
      setFn(created);
      setView('function');
    } catch (e) {
      setError(e.message);
    } finally {
      setCreating(false);
    }
  };

  const reset = () => {
    setFn(null);
    setView('create');
    setState(initialState);
    setErrors({});
    setError(null);
  };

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
            header={{ text: 'AWS Lambda', href: '#/functions' }}
            activeHref="#/functions"
            onFollow={followLink}
            items={[
              { type: 'link', text: 'Dashboard', href: '#' },
              { type: 'link', text: 'Applications', href: '#' },
              { type: 'link', text: 'Functions', href: '#/functions' },
              {
                type: 'section',
                text: 'Additional resources',
                items: [
                  {
                    type: 'link',
                    text: 'Code signing configurations',
                    href: '#',
                  },
                  { type: 'link', text: 'Event source mappings', href: '#' },
                  { type: 'link', text: 'Layers', href: '#' },
                  { type: 'link', text: 'Replicas', href: '#' },
                ],
              },
            ]}
          />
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
        breadcrumbs={
          <BreadcrumbGroup
            onFollow={followLink}
            items={[
              { text: 'Lambda', href: '#/functions' },
              { text: 'Functions', href: '#/functions' },
              ...(view === 'function' && fn
                ? [{ text: fn.name, href: '#' }]
                : view === 'create'
                  ? [{ text: 'Create function', href: '#' }]
                  : []),
            ]}
          />
        }
        toolsHide={true}
        content={
          view === 'list' ? (
            <FunctionsList
              functions={functions}
              loading={listLoading}
              error={listError}
              onOpen={openFunction}
              onCreate={reset}
              onRefresh={realMode ? refreshRealFunctions : () => undefined}
              onDelete={requestDelete}
            />
          ) : view === 'function' && fn ? (
            <FunctionView
              fn={fn}
              setFn={setFn}
              onCreateAnother={reset}
              onDeleteFunction={requestDelete}
              real={realMode && Boolean(fn.flociSynced)}
              onFlociLost={loseFloci}
            />
          ) : (
            <CreateFunction
              state={state}
              setState={setState}
              errors={errors}
              error={error}
              creating={creating}
              onCreate={handleCreate}
              onCancel={() => {
                setState(initialState);
                setErrors({});
                setError(null);
                if (functions.length) setView('list');
              }}
            />
          )
        }
      />
      <DeleteFunctionModal
        fnName={deleteName}
        onDismiss={() => setDeleteName(null)}
        onConfirm={confirmDelete}
        busy={deleting}
        error={deleteError}
      />
      {tutorialActive && (
        <TutorialOverlay
          key={tutorialKey}
          section={tutorialSection}
          onExit={() => setTutorialActive(false)}
        />
      )}
    </>
  );
}
