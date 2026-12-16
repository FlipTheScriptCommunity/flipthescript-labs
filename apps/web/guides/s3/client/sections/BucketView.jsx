import React, { useEffect, useMemo, useState } from 'react';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import Tabs from '@cloudscape-design/components/tabs';
import Table from '@cloudscape-design/components/table';
import Container from '@cloudscape-design/components/container';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import Link from '@cloudscape-design/components/link';
import Box from '@cloudscape-design/components/box';
import Alert from '@cloudscape-design/components/alert';
import Icon from '@cloudscape-design/components/icon';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { BLOCK_PUBLIC_ACCESS_OPTIONS, REGIONS } from '../data';

// A bucket's page: Objects (folders are key prefixes ending in "/"),
// Properties and Permissions — the tabs a beginner actually needs.

const regionLabel = (value) => {
  const region = REGIONS.find((r) => r.value === value);
  return region ? `${region.label.replace(` ${value}`, '')} ${value}` : value;
};

const typeOf = (name) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '-';
};

// What's directly inside a folder: sub-folders first, then objects.
export function itemsAt(objects, prefix) {
  const folders = new Map();
  const files = [];
  for (const o of objects) {
    if (!o.key.startsWith(prefix)) continue;
    const rest = o.key.slice(prefix.length);
    if (!rest) continue; // the folder's own marker object
    const slash = rest.indexOf('/');
    if (slash >= 0) {
      const name = rest.slice(0, slash + 1);
      if (!folders.has(name)) {
        folders.set(name, { kind: 'folder', key: prefix + name, name });
      }
    } else {
      files.push({ ...o, kind: 'object', name: rest });
    }
  }
  return [
    ...[...folders.values()].sort((a, b) => a.name.localeCompare(b.name)),
    ...files.sort((a, b) => a.name.localeCompare(b.name)),
  ];
}

function ObjectsTab({
  bucket,
  objects,
  prefix,
  real,
  onOpenFolder,
  onOpenObject,
  onUpload,
  onCreateFolder,
  onDelete,
  onRefresh,
  onCopy,
  onDownload,
  onOpenContent,
}) {
  const items = useMemo(() => itemsAt(objects, prefix), [objects, prefix]);
  const [selected, setSelected] = useState([]);
  useEffect(() => setSelected([]), [prefix, objects]);
  const one = selected.length === 1 ? selected[0] : null;
  const oneObject = one && one.kind === 'object' ? one : null;
  const s3Uri = (item) => `s3://${bucket.name}/${item.key}`;

  return (
    <Table
      selectionType="multi"
      selectedItems={selected}
      onSelectionChange={(e) => setSelected(e.detail.selectedItems)}
      trackBy="key"
      header={
        <Header
          variant="h2"
          counter={`(${items.length})`}
          description="Objects are the fundamental entities stored in Amazon S3. Folders group objects by a shared key prefix."
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                iconName="refresh"
                ariaLabel="Refresh"
                onClick={onRefresh}
              />
              <Button
                disabled={!one}
                onClick={() => onCopy(s3Uri(one), 'S3 URI')}
              >
                Copy S3 URI
              </Button>
              <Button
                disabled={!oneObject || !real}
                onClick={() => onDownload(oneObject)}
              >
                Download
              </Button>
              <Button
                disabled={!oneObject || !real}
                iconName="external"
                iconAlign="right"
                onClick={() => onOpenContent(oneObject)}
              >
                Open
              </Button>
              <Button
                disabled={!selected.length}
                onClick={() => onDelete(selected)}
              >
                Delete
              </Button>
              <Button onClick={onCreateFolder}>Create folder</Button>
              <Button
                variant="primary"
                onClick={onUpload}
                id="action-open-upload"
              >
                Upload
              </Button>
            </SpaceBetween>
          }
        >
          Objects
        </Header>
      }
      columnDefinitions={[
        {
          id: 'name',
          header: 'Name',
          cell: (item) =>
            item.kind === 'folder' ? (
              <span className="s3-folder-cell">
                <Icon name="folder" />
                <Link
                  href="#"
                  onFollow={(e) => {
                    e.preventDefault();
                    onOpenFolder(item.key);
                  }}
                >
                  {item.name}
                </Link>
              </span>
            ) : (
              <Link
                href="#"
                onFollow={(e) => {
                  e.preventDefault();
                  onOpenObject(item);
                }}
              >
                {item.name}
              </Link>
            ),
        },
        {
          id: 'type',
          header: 'Type',
          cell: (item) =>
            item.kind === 'folder' ? 'Folder' : typeOf(item.name),
        },
        {
          id: 'uploadedAt',
          header: 'Last modified',
          cell: (item) =>
            item.kind === 'folder'
              ? '-'
              : new Date(item.uploadedAt).toLocaleString(),
        },
        {
          id: 'size',
          header: 'Size',
          cell: (item) => (item.kind === 'folder' ? '-' : item.sizeLabel),
        },
        {
          id: 'storageClass',
          header: 'Storage class',
          cell: (item) => (item.kind === 'folder' ? '-' : item.storageClass),
        },
      ]}
      items={items}
      empty={
        <Box textAlign="center" color="inherit">
          <Box variant="strong">No objects</Box>
          <Box variant="p" color="inherit">
            You don&apos;t have any objects in this{' '}
            {prefix ? 'folder' : 'bucket'}.
          </Box>
          <Button onClick={onUpload}>Upload</Button>
        </Box>
      }
    />
  );
}

function PropertiesTab({ bucket, real }) {
  const notifications = bucket.notifications || [];
  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Bucket overview</Header>}>
        <KeyValuePairs
          columns={3}
          items={[
            { label: 'AWS Region', value: regionLabel(bucket.region) },
            {
              label: 'Amazon Resource Name (ARN)',
              value: `arn:aws:s3:::${bucket.name}`,
            },
            {
              label: 'Creation date',
              value: bucket.createdAt
                ? new Date(bucket.createdAt).toLocaleString()
                : '-',
            },
          ]}
        />
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            description="Versioning is a means of keeping multiple variants of an object in the same bucket."
          >
            Bucket Versioning
          </Header>
        }
      >
        <KeyValuePairs
          items={[
            {
              label: 'Bucket Versioning',
              value: bucket.versioning === 'enable' ? 'Enabled' : 'Disabled',
            },
          ]}
        />
      </Container>

      <Table
        header={
          <Header
            variant="h2"
            counter={`(${(bucket.tags || []).length})`}
            description="You can use bucket tags to track storage costs and organize buckets."
          >
            Tags
          </Header>
        }
        columnDefinitions={[
          { id: 'key', header: 'Key', cell: (t) => t.key },
          { id: 'value', header: 'Value', cell: (t) => t.value || '-' },
        ]}
        items={bucket.tags || []}
        empty={
          <Box color="inherit">No tags associated with this resource.</Box>
        }
      />

      <Container
        header={
          <Header
            variant="h2"
            description="Server-side encryption is automatically applied to new objects stored in this bucket."
          >
            Default encryption
          </Header>
        }
      >
        <KeyValuePairs
          items={[
            {
              label: 'Encryption type',
              value:
                bucket.encryptionType === 'SSE-KMS'
                  ? 'Server-side encryption with AWS Key Management Service keys (SSE-KMS)'
                  : 'Server-side encryption with Amazon S3 managed keys (SSE-S3)',
            },
          ]}
        />
      </Container>

      <Table
        header={
          <Header
            variant="h2"
            counter={`(${notifications.length})`}
            description="Send a notification when specific events occur in your bucket — for example, to run a Lambda function when an object is created."
          >
            Event notifications
          </Header>
        }
        columnDefinitions={[
          { id: 'id', header: 'Name', cell: (n) => n.id || '-' },
          {
            id: 'events',
            header: 'Event types',
            cell: (n) => n.events.join(', ').replace(/s3:/g, ''),
          },
          { id: 'filters', header: 'Filters', cell: (n) => n.filters || '-' },
          { id: 'type', header: 'Destination type', cell: (n) => n.type },
          {
            id: 'destination',
            header: 'Destination',
            cell: (n) => n.destination.split(':').pop(),
          },
        ]}
        items={notifications}
        empty={
          <Box color="inherit">
            {real
              ? 'No event notifications. Add one from a Lambda function’s "Add trigger".'
              : 'No event notifications.'}
          </Box>
        }
      />
    </SpaceBetween>
  );
}

function PermissionsTab({ bucket }) {
  const bpa = bucket.blockPublicAccess || {
    blockNewAcls: true,
    blockAnyAcls: true,
    blockNewPolicies: true,
    blockAnyPolicies: true,
  };
  const all = BLOCK_PUBLIC_ACCESS_OPTIONS.every((o) => bpa[o.key]);
  const status = (on) => (
    <StatusIndicator type={on ? 'success' : 'warning'}>
      {on ? 'On' : 'Off'}
    </StatusIndicator>
  );
  return (
    <Container
      header={
        <Header
          variant="h2"
          description="Public access is granted to buckets and objects through access control lists (ACLs), bucket policies, access point policies, or all."
        >
          Block public access (bucket settings)
        </Header>
      }
    >
      <SpaceBetween size="m">
        <KeyValuePairs
          items={[{ label: 'Block all public access', value: status(all) }]}
        />
        <KeyValuePairs
          columns={1}
          items={BLOCK_PUBLIC_ACCESS_OPTIONS.map((o) => ({
            label: o.label,
            value: status(bpa[o.key]),
          }))}
        />
      </SpaceBetween>
    </Container>
  );
}

export default function BucketView({
  bucket,
  objects,
  prefix,
  real,
  showCreatedBanner,
  onDismissBanner,
  ...objectActions
}) {
  const [tab, setTab] = useState('objects');
  return (
    <ContentLayout
      header={
        <Header variant="h1" description={`s3://${bucket.name}/${prefix}`}>
          {prefix ? prefix.split('/').slice(-2, -1)[0] : bucket.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        {showCreatedBanner && (
          <Alert
            type="success"
            header="Successfully created bucket"
            dismissible
            onDismiss={onDismissBanner}
          >
            {bucket.name} was created in {bucket.region}. To upload files and
            folders, or to configure additional bucket settings, choose Upload.
          </Alert>
        )}
        {prefix ? (
          <ObjectsTab
            bucket={bucket}
            objects={objects}
            prefix={prefix}
            real={real}
            {...objectActions}
          />
        ) : (
          <Tabs
            activeTabId={tab}
            onChange={(e) => setTab(e.detail.activeTabId)}
            tabs={[
              {
                id: 'objects',
                label: 'Objects',
                content: (
                  <ObjectsTab
                    bucket={bucket}
                    objects={objects}
                    prefix={prefix}
                    real={real}
                    {...objectActions}
                  />
                ),
              },
              {
                id: 'properties',
                label: 'Properties',
                content: <PropertiesTab bucket={bucket} real={real} />,
              },
              {
                id: 'permissions',
                label: 'Permissions',
                content: <PermissionsTab bucket={bucket} />,
              },
            ]}
          />
        )}
      </SpaceBetween>
    </ContentLayout>
  );
}
