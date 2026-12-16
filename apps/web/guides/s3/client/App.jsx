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

import GeneralConfiguration from './sections/GeneralConfiguration';
import ObjectOwnership from './sections/ObjectOwnership';
import BlockPublicAccess from './sections/BlockPublicAccess';
import BucketVersioning from './sections/BucketVersioning';
import Tags from './sections/Tags';
import DefaultEncryption from './sections/DefaultEncryption';
import AdvancedSettings from './sections/AdvancedSettings';
import SummaryPanel from './sections/SummaryPanel';
import BucketView from './sections/BucketView';
import ObjectDetail from './sections/ObjectDetail';
import {
  DeleteBucketModal,
  EmptyBucketModal,
  DeleteObjectsModal,
  CreateFolderModal,
} from './sections/S3Modals';
import UploadPanel from './sections/UploadPanel';
import UploadSuccess from './sections/UploadSuccess';
import BucketsList from './sections/BucketsList';
import { loadGuideState, saveGuideState } from '../../_shared/guide-storage';
import { IN_LAB } from '../../_shared/embed-mode';
import { FLOCI_ENDPOINT } from '../../_shared/floci-bridge';
import TutorialOverlay from './TutorialOverlay';
import { mockCreateBucket } from './mockCreateBucket';
import { mockUploadObject } from './mockUpload';
import {
  subscribeToFlociStatus,
  reportToSite,
  flociCreateBucket,
  flociPutObject,
  flociListBuckets,
  flociLoadBucket,
  flociDeleteObjects,
  flociEmptyBucket,
  flociDeleteBucket,
  flociCreateFolder,
  flociGetObjectBlob,
  isNetworkError,
  describeError,
} from './floci';

const initialFormState = {
  name: '',
  region: 'us-east-1',
  objectOwnership: 'bucket-owner-enforced',
  blockPublicAccess: {
    blockNewAcls: true,
    blockAnyAcls: true,
    blockNewPolicies: true,
    blockAnyPolicies: true,
  },
  publicAccessAcknowledged: false,
  versioning: 'disable',
  tags: [],
  encryptionType: 'SSE-S3',
  kmsKey: 'aws/s3',
  bucketKeyEnabled: true,
  objectLockEnabled: false,
};

const initialUploadState = { file: null, prefix: '', storageClass: 'STANDARD' };

// Simulation mode remembers buckets (and uploaded objects' details) in this
// browser, so a refresh doesn't wipe them. Real mode reads them from Floci.
const SIM_KEY = 's3';
const loadSimBuckets = () => loadGuideState(SIM_KEY, { buckets: [] }).buckets;

export default function App() {
  const [formState, setFormState] = useState(initialFormState);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState(null);

  // 'buckets' | 'create' | 'bucket' | 'object' | 'upload' | 'upload-success'
  // Like the real console, land on the bucket list — unless there are no
  // buckets yet, in which case go straight to the guided "Create bucket".
  const [view, setView] = useState(() =>
    loadSimBuckets().length ? 'buckets' : 'create',
  );
  const [bucket, setBucket] = useState(null);
  // Every object in the open bucket (flat keys; folders are "a/b/" prefixes).
  const [objects, setObjects] = useState([]);
  const [prefix, setPrefix] = useState(''); // the folder being browsed
  const [openObject, setOpenObject] = useState(null); // the object page

  // Confirmation banners (Copied, Deleted, ...), like the real console's.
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

  // Destructive actions wait for a typed confirmation (S3Modals.jsx).
  const [deleteBucketTarget, setDeleteBucketTarget] = useState(null);
  const [emptyTarget, setEmptyTarget] = useState(null);
  const [deleteItems, setDeleteItems] = useState(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState(null);
  const [showCreatedBanner, setShowCreatedBanner] = useState(false);

  const [uploadState, setUploadState] = useState(initialUploadState);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [uploadResult, setUploadResult] = useState(null);

  // Optional real mode (see floci.js): the guide page — outside this iframe —
  // owns the Floci connection and tells us when it's on. Nothing about it is
  // shown inside the console itself.
  const [realMode, setRealMode] = useState(false);
  useEffect(() => subscribeToFlociStatus(setRealMode), []);

  // A real call failed at the network level: Floci went away mid-guide. Drop
  // back to simulation and let the page tell the student.
  const loseFloci = useCallback(() => {
    setRealMode(false);
    reportToSite({ type: 'floci-lost' });
  }, []);

  // ---- the bucket list: from this browser (simulation) or from Floci ----
  const [simBuckets, setSimBuckets] = useState(loadSimBuckets);
  useEffect(
    () => saveGuideState(SIM_KEY, { buckets: simBuckets }),
    [simBuckets],
  );
  const [realBuckets, setRealBuckets] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const buckets = realMode ? realBuckets : simBuckets;

  const refreshRealBuckets = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      const list = await flociListBuckets();
      setRealBuckets(list);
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
  // console shows, so go back to the bucket list. An untouched "Create
  // bucket" form is left alone unless there are buckets to show instead.
  const formPristine = useRef(true);
  formPristine.current = formState === initialFormState;
  const firstModeRun = useRef(true);
  useEffect(() => {
    if (firstModeRun.current) {
      firstModeRun.current = false;
      return;
    }
    setShowCreatedBanner(false);
    if (realMode) {
      setView((v) => (v === 'create' ? v : 'buckets'));
      refreshRealBuckets().then((list) => {
        if (list.length) {
          setView((v) =>
            v === 'create' && formPristine.current ? 'buckets' : v,
          );
        }
      });
    } else {
      setView((v) =>
        v === 'create' ? v : simBuckets.length ? 'buckets' : 'create',
      );
    }
    // Only react to the mode changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [realMode]);

  const goToBuckets = () => {
    setShowCreatedBanner(false);
    setView('buckets');
    if (realMode) refreshRealBuckets();
  };

  const startCreateBucket = () => {
    setFormState(initialFormState);
    setCreateError(null);
    setView('create');
  };

  const openBucket = async (b) => {
    setShowCreatedBanner(false);
    setPrefix('');
    setOpenObject(null);
    if (!realMode) {
      setBucket({
        name: b.name,
        region: b.region,
        versioning: b.versioning,
        encryptionType: b.encryptionType,
        createdAt: b.createdAt,
        tags: b.tags || [],
        blockPublicAccess: b.blockPublicAccess,
        notifications: [],
      });
      setObjects(b.objects || []);
      setView('bucket');
      return;
    }
    setListLoading(true);
    setListError(null);
    try {
      const loaded = await flociLoadBucket(b);
      setBucket(loaded.bucket);
      setObjects(loaded.objects);
      setView('bucket');
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      else setListError(describeError(e));
    } finally {
      setListLoading(false);
    }
  };

  // Real mode: re-read the bucket (e.g. after uploading from the CLI, or
  // after a Lambda trigger wrote to it).
  const refreshObjects = async () => {
    if (!bucket?.flociSynced) return;
    try {
      const loaded = await flociLoadBucket(bucket);
      setBucket(loaded.bucket);
      setObjects(loaded.objects);
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      else notify('error', describeError(e));
    }
  };

  // Simulation mode keeps each bucket's objects in this browser too.
  const updateSimObjects = (bucketName, update) =>
    setSimBuckets((prev) =>
      prev.map((b) =>
        b.name === bucketName ? { ...b, objects: update(b.objects || []) } : b,
      ),
    );

  // A real-mode failure: lost Floci, or a real S3 error to show.
  const failWith = (e, setError) => {
    if (isNetworkError(e)) loseFloci();
    setError(describeError(e));
  };

  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('success', `${label} copied: ${text}`);
    } catch {
      notify('error', `Couldn't copy the ${label}.`);
    }
  };

  const objectUrl = (o) =>
    bucket?.flociSynced
      ? `${FLOCI_ENDPOINT}/${bucket.name}/${o.key.split('/').map(encodeURIComponent).join('/')}`
      : `https://${bucket?.name}.s3.${bucket?.region}.amazonaws.com/${o.key.split('/').map(encodeURIComponent).join('/')}`;

  // Open / Download read the real object from Floci.
  const fetchBlob = async (o) => {
    try {
      return await flociGetObjectBlob(bucket, o.key);
    } catch (e) {
      if (isNetworkError(e)) loseFloci();
      notify('error', describeError(e));
      return null;
    }
  };
  const downloadObject = async (o) => {
    const blob = await fetchBlob(o);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = o.key.split('/').pop();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const openObjectContent = async (o) => {
    const blob = await fetchBlob(o);
    if (!blob) return;
    window.open(URL.createObjectURL(blob), '_blank');
  };

  const closeModals = () => {
    setDeleteBucketTarget(null);
    setEmptyTarget(null);
    setDeleteItems(null);
    setCreatingFolder(false);
    setModalError(null);
  };

  const confirmEmptyBucket = async () => {
    const target = emptyTarget;
    setModalBusy(true);
    setModalError(null);
    try {
      if (realMode) await flociEmptyBucket(target);
      else updateSimObjects(target.name, () => []);
      if (bucket?.name === target.name) setObjects([]);
      closeModals();
      notify('success', `Successfully emptied bucket "${target.name}".`);
    } catch (e) {
      failWith(e, setModalError);
    } finally {
      setModalBusy(false);
    }
  };

  const confirmDeleteBucket = async () => {
    const target = deleteBucketTarget;
    setModalBusy(true);
    setModalError(null);
    try {
      if (realMode) {
        await flociDeleteBucket(target);
        setRealBuckets((prev) => prev.filter((b) => b.name !== target.name));
      } else {
        const stored = simBuckets.find((b) => b.name === target.name);
        if (stored?.objects?.length) {
          setModalError('not-empty');
          return;
        }
        setSimBuckets((prev) => prev.filter((b) => b.name !== target.name));
      }
      closeModals();
      notify('success', `Successfully deleted bucket "${target.name}".`);
      if (bucket?.name === target.name) {
        setBucket(null);
        setView('buckets');
      }
    } catch (e) {
      if (e?.name === 'BucketNotEmpty') setModalError('not-empty');
      else failWith(e, setModalError);
    } finally {
      setModalBusy(false);
    }
  };

  const confirmDeleteObjects = async () => {
    const keys = deleteItems.map((item) => item.key);
    const matches = (k) =>
      keys.some((key) => (key.endsWith('/') ? k.startsWith(key) : k === key));
    setModalBusy(true);
    setModalError(null);
    try {
      let count;
      if (bucket.flociSynced) {
        count = await flociDeleteObjects(bucket, keys);
      } else {
        count = objects.filter((o) => matches(o.key)).length;
        updateSimObjects(bucket.name, (list) =>
          list.filter((o) => !matches(o.key)),
        );
      }
      setObjects((prev) => prev.filter((o) => !matches(o.key)));
      closeModals();
      notify(
        'success',
        `Successfully deleted ${count} object${count === 1 ? '' : 's'}.`,
      );
      if (view === 'object') setView('bucket');
    } catch (e) {
      failWith(e, setModalError);
    } finally {
      setModalBusy(false);
    }
  };

  const confirmCreateFolder = async (key) => {
    if (objects.some((o) => o.key === key || o.key.startsWith(key))) {
      setModalError('A folder with this name already exists.');
      return;
    }
    setModalBusy(true);
    setModalError(null);
    try {
      const folder = {
        key,
        bytes: 0,
        sizeLabel: '0 Bytes',
        storageClass: 'STANDARD',
        s3Uri: `s3://${bucket.name}/${key}`,
        uploadedAt: new Date().toISOString(),
      };
      if (bucket.flociSynced) await flociCreateFolder(bucket, key);
      else updateSimObjects(bucket.name, (list) => [...list, folder]);
      setObjects((prev) => [...prev, folder]);
      closeModals();
      notify(
        'success',
        `Successfully created folder "${key.slice(prefix.length, -1)}".`,
      );
    } catch (e) {
      failWith(e, setModalError);
    } finally {
      setModalBusy(false);
    }
  };

  // The guided walkthrough opens automatically on the "create bucket" form —
  // this embed *is* the lab, so students should land straight in the
  // tutorial rather than needing to find it. A second, shorter walkthrough
  // auto-opens the first time the upload screen is shown.
  const [tutorialActive, setTutorialActive] = useState(!IN_LAB);
  const [tutorialSection, setTutorialSection] = useState('create');
  const [tutorialKey, setTutorialKey] = useState(0);
  const [uploadTutorialShown, setUploadTutorialShown] = useState(false);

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

  useEffect(() => {
    if (view === 'upload' && !uploadTutorialShown && !IN_LAB) {
      setTutorialSection('upload');
      setTutorialKey((k) => k + 1);
      setTutorialActive(true);
      setUploadTutorialShown(true);
      scrollEmbedIntoView();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const openTutorial = () => {
    setTutorialSection(view === 'upload' ? 'upload' : 'create');
    setTutorialKey((k) => k + 1);
    setTutorialActive(true);
    scrollEmbedIntoView();
  };

  const closeTutorial = () => setTutorialActive(false);

  const handleCreateBucket = async () => {
    setCreating(true);
    setCreateError(null);
    try {
      // In real mode Floci itself rejects a duplicate name; in simulation
      // the console has to.
      if (!realMode && simBuckets.some((b) => b.name === formState.name)) {
        setCreateError(
          'A bucket with the same name already exists. Choose a different bucket name.',
        );
        return;
      }

      // The mock runs first either way: it's the console's own validation.
      const data = await mockCreateBucket(formState);

      let floci = null;
      if (realMode) {
        try {
          floci = await flociCreateBucket(formState);
        } catch (e) {
          if (!isNetworkError(e)) {
            // A real S3 error (e.g. BucketAlreadyOwnedByYou) — show it, just
            // like the real console would, and stay on the form.
            setCreateError(describeError(e));
            return;
          }
          loseFloci();
        }
      }
      if (floci) {
        reportToSite({
          type: 'floci-activity',
          activity: {
            kind: 'bucket-created',
            bucket: formState.name,
            region: data.region,
            warnings: floci.warnings,
          },
        });
      }

      const created = {
        name: formState.name,
        region: data.region,
        versioning: formState.versioning,
        encryptionType: formState.encryptionType,
        flociSynced: Boolean(floci),
      };
      const createdAt = new Date().toISOString();
      if (floci) {
        setRealBuckets((prev) => [
          ...prev,
          { name: created.name, region: created.region, createdAt },
        ]);
      } else {
        setSimBuckets((prev) => [
          ...prev,
          {
            name: created.name,
            region: created.region,
            versioning: created.versioning,
            encryptionType: created.encryptionType,
            tags: formState.tags.filter((t) => t.key.trim()),
            blockPublicAccess: formState.blockPublicAccess,
            createdAt,
            objects: [],
          },
        ]);
      }
      setBucket({
        ...created,
        createdAt,
        tags: formState.tags.filter((t) => t.key.trim()),
        blockPublicAccess: formState.blockPublicAccess,
        notifications: [],
      });
      setObjects([]);
      setPrefix('');
      setShowCreatedBanner(true);
      setView('bucket');
    } catch (e) {
      setCreateError(e.message);
    } finally {
      setCreating(false);
    }
  };

  const handleStartUpload = () => {
    setUploadError(null);
    // Like the real console, upload into the folder being browsed.
    setUploadState({ ...initialUploadState, prefix });
    setView('upload');
  };

  const handleSubmitUpload = async () => {
    setUploading(true);
    setUploadError(null);
    try {
      const result = await mockUploadObject({
        bucketName: bucket.name,
        region: bucket.region,
        file: uploadState.file,
        prefix: uploadState.prefix,
        storageClass: uploadState.storageClass,
        encryptionType: bucket.encryptionType,
      });

      // Mirror the upload to Floci only if the bucket itself exists there.
      if (realMode && bucket.flociSynced) {
        try {
          const real = await flociPutObject({
            bucketName: bucket.name,
            region: bucket.region,
            key: result.key,
            file: uploadState.file,
            storageClass: uploadState.storageClass,
          });
          result.flociSynced = true;
          if (real.etag) result.etag = real.etag;
          if (real.versionId) result.versionId = real.versionId;
          reportToSite({
            type: 'floci-activity',
            activity: {
              kind: 'object-uploaded',
              bucket: bucket.name,
              region: bucket.region,
              key: result.key,
              contentType: uploadState.file.type || 'application/octet-stream',
            },
          });
        } catch (e) {
          if (!isNetworkError(e)) {
            setUploadError(describeError(e));
            return;
          }
          loseFloci();
        }
      }

      setUploadResult(result);
      setObjects((prev) => [...prev, result]);
      if (!result.flociSynced) {
        setSimBuckets((prev) =>
          prev.map((b) =>
            b.name === bucket.name
              ? { ...b, objects: [...(b.objects || []), result] }
              : b,
          ),
        );
      }
      setView('upload-success');
    } catch (e) {
      setUploadError(e.message);
    } finally {
      setUploading(false);
    }
  };

  const handleCloseUploadSuccess = () => {
    setUploadResult(null);
    setView('bucket');
  };

  const handleCancelUpload = () => setView('bucket');

  const breadcrumbItems = (() => {
    const base = [
      { text: 'S3', href: '#/buckets' },
      { text: 'Buckets', href: '#/buckets' },
    ];
    if (view === 'buckets') return base;
    if (view === 'create')
      return [...base, { text: 'Create bucket', href: '#' }];
    if (!bucket) return base;
    const items = [...base, { text: bucket.name, href: '#/bucket' }];
    // One crumb per folder level of the folder being browsed.
    let path = '';
    for (const part of prefix.split('/').filter(Boolean)) {
      path += `${part}/`;
      items.push({ text: part, href: `#/prefix/${encodeURIComponent(path)}` });
    }
    if (view === 'object' && openObject) {
      items.push({ text: openObject.key.split('/').pop(), href: '#' });
    }
    if (view === 'upload' || view === 'upload-success') {
      items.push({ text: 'Upload', href: '#' });
    }
    return items;
  })();

  // In-console navigation (breadcrumbs and the side nav).
  const followLink = (e) => {
    e.preventDefault();
    const href = e.detail.href;
    if (href === '#/buckets') goToBuckets();
    if (href === '#/bucket' && bucket) {
      setPrefix('');
      setView('bucket');
    }
    if (href.startsWith('#/prefix/')) {
      setPrefix(decodeURIComponent(href.slice('#/prefix/'.length)));
      setView('bucket');
    }
  };

  const objectActions = {
    onOpenFolder: (key) => {
      setShowCreatedBanner(false);
      setPrefix(key);
    },
    onOpenObject: (o) => {
      setOpenObject(o);
      setView('object');
    },
    onUpload: handleStartUpload,
    onCreateFolder: () => {
      setModalError(null);
      setCreatingFolder(true);
    },
    onDelete: (items) => {
      setModalError(null);
      setDeleteItems(items);
    },
    onRefresh: refreshObjects,
    onCopy: copy,
    onDownload: downloadObject,
    onOpenContent: openObjectContent,
  };

  let content;
  if (view === 'buckets') {
    content = (
      <BucketsList
        buckets={buckets}
        loading={listLoading}
        error={listError}
        onOpen={openBucket}
        onCreate={startCreateBucket}
        onRefresh={realMode ? refreshRealBuckets : () => {}}
        onCopyArn={(b) => copy(`arn:aws:s3:::${b.name}`, 'ARN')}
        onEmpty={(b) => {
          setModalError(null);
          setEmptyTarget(b);
        }}
        onDelete={(b) => {
          setModalError(null);
          setDeleteBucketTarget(b);
        }}
      />
    );
  } else if (view === 'create') {
    content = (
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Buckets are containers for data stored in S3."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  onClick={() => {
                    setFormState(initialFormState);
                    if (buckets.length) setView('buckets');
                  }}
                >
                  Cancel
                </Button>
              </SpaceBetween>
            }
          >
            Create bucket
          </Header>
        }
      >
        <div className="launch-grid">
          <div className="launch-main">
            <SpaceBetween size="l">
              <div id="section-general-configuration">
                <GeneralConfiguration
                  state={formState}
                  setState={setFormState}
                />
              </div>
              <div id="section-object-ownership">
                <ObjectOwnership state={formState} setState={setFormState} />
              </div>
              <div id="section-block-public-access">
                <BlockPublicAccess state={formState} setState={setFormState} />
              </div>
              <div id="section-bucket-versioning">
                <BucketVersioning state={formState} setState={setFormState} />
              </div>
              <div id="section-tags">
                <Tags state={formState} setState={setFormState} />
              </div>
              <div id="section-default-encryption">
                <DefaultEncryption state={formState} setState={setFormState} />
              </div>
              <div id="section-advanced-settings">
                <AdvancedSettings state={formState} setState={setFormState} />
              </div>
            </SpaceBetween>
          </div>
          <div id="section-summary" className="launch-summary">
            <SummaryPanel
              state={formState}
              onCreate={handleCreateBucket}
              creating={creating}
              error={createError}
            />
          </div>
        </div>
      </ContentLayout>
    );
  } else if (view === 'bucket' && bucket) {
    content = (
      <BucketView
        bucket={bucket}
        objects={objects}
        prefix={prefix}
        real={Boolean(bucket.flociSynced)}
        showCreatedBanner={showCreatedBanner}
        onDismissBanner={() => setShowCreatedBanner(false)}
        {...objectActions}
      />
    );
  } else if (view === 'object' && bucket && openObject) {
    content = (
      <ObjectDetail
        bucket={bucket}
        object={openObject}
        objectUrl={objectUrl(openObject)}
        real={Boolean(bucket.flociSynced)}
        onCopy={copy}
        onDownload={downloadObject}
        onOpenContent={openObjectContent}
        onDelete={objectActions.onDelete}
      />
    );
  } else if (view === 'upload' && bucket) {
    content = (
      <UploadPanel
        bucket={bucket}
        upload={uploadState}
        setUpload={setUploadState}
        onSubmit={handleSubmitUpload}
        uploading={uploading}
        error={uploadError}
        onCancel={handleCancelUpload}
        realMode={realMode && bucket.flociSynced}
      />
    );
  } else if (view === 'upload-success' && uploadResult) {
    content = (
      <UploadSuccess result={uploadResult} onClose={handleCloseUploadSuccess} />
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
            header={{ text: 'Amazon S3', href: '#/buckets' }}
            activeHref="#/buckets"
            onFollow={followLink}
            items={[
              { type: 'link', text: 'Buckets', href: '#/buckets' },
              { type: 'link', text: 'Access Points', href: '#' },
              { type: 'link', text: 'Batch Operations', href: '#' },
              {
                type: 'section',
                text: 'Access Management',
                items: [
                  {
                    type: 'link',
                    text: 'Block Public Access settings for this account',
                    href: '#',
                  },
                  { type: 'link', text: 'Access Analyzer for S3', href: '#' },
                ],
              },
              {
                type: 'section',
                text: 'Insights',
                items: [{ type: 'link', text: 'Storage Lens', href: '#' }],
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
      <DeleteBucketModal
        bucket={deleteBucketTarget}
        onDismiss={closeModals}
        onConfirm={confirmDeleteBucket}
        onEmpty={() => {
          setEmptyTarget(deleteBucketTarget);
          setDeleteBucketTarget(null);
          setModalError(null);
        }}
        busy={modalBusy}
        error={modalError}
      />
      <EmptyBucketModal
        bucket={emptyTarget}
        onDismiss={closeModals}
        onConfirm={confirmEmptyBucket}
        busy={modalBusy}
        error={modalError}
      />
      <DeleteObjectsModal
        items={deleteItems}
        onDismiss={closeModals}
        onConfirm={confirmDeleteObjects}
        busy={modalBusy}
        error={modalError}
      />
      <CreateFolderModal
        visible={creatingFolder}
        prefix={prefix}
        onDismiss={closeModals}
        onConfirm={confirmCreateFolder}
        busy={modalBusy}
        error={modalError}
      />
      {tutorialActive && (view === 'create' || view === 'upload') && (
        <TutorialOverlay
          key={tutorialKey}
          section={tutorialSection}
          onExit={closeTutorial}
        />
      )}
    </>
  );
}
