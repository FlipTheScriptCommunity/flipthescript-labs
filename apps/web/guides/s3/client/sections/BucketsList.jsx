import React, { useEffect, useState } from 'react';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import Table from '@cloudscape-design/components/table';
import Link from '@cloudscape-design/components/link';
import Button from '@cloudscape-design/components/button';
import Box from '@cloudscape-design/components/box';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Alert from '@cloudscape-design/components/alert';
import { REGIONS } from '../data';

const regionLabel = (value) => {
  const region = REGIONS.find((r) => r.value === value);
  return region ? region.label.replace(` ${value}`, '') + ` (${value})` : value;
};

// The S3 console's landing page: the account's general purpose buckets.
// Select one to Copy ARN, Empty or Delete it, like the real console.
export default function BucketsList({
  buckets,
  loading,
  error,
  onOpen,
  onCreate,
  onRefresh,
  onCopyArn,
  onEmpty,
  onDelete,
}) {
  const [selected, setSelected] = useState([]);
  // Drop a selection that no longer exists (deleted, or the list reloaded).
  useEffect(() => {
    setSelected((sel) =>
      sel.filter((b) => buckets.some((x) => x.name === b.name)),
    );
  }, [buckets]);
  const one = selected[0];

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="Buckets are containers for data stored in S3."
        >
          Amazon S3
        </Header>
      }
    >
      <SpaceBetween size="l">
        {error && <Alert type="error">{error}</Alert>}
        <Table
          loading={loading}
          loadingText="Loading buckets"
          selectionType="single"
          selectedItems={selected}
          onSelectionChange={(e) => setSelected(e.detail.selectedItems)}
          trackBy="name"
          header={
            <Header
              variant="h2"
              counter={loading ? undefined : `(${buckets.length})`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button
                    iconName="refresh"
                    ariaLabel="Refresh"
                    onClick={onRefresh}
                  />
                  <Button disabled={!one} onClick={() => onCopyArn(one)}>
                    Copy ARN
                  </Button>
                  <Button disabled={!one} onClick={() => onEmpty(one)}>
                    Empty
                  </Button>
                  <Button disabled={!one} onClick={() => onDelete(one)}>
                    Delete
                  </Button>
                  <Button
                    variant="primary"
                    onClick={onCreate}
                    id="action-create-bucket"
                  >
                    Create bucket
                  </Button>
                </SpaceBetween>
              }
            >
              General purpose buckets
            </Header>
          }
          columnDefinitions={[
            {
              id: 'name',
              header: 'Name',
              cell: (b) => (
                <Link
                  href="#"
                  onFollow={(e) => {
                    e.preventDefault();
                    onOpen(b);
                  }}
                >
                  {b.name}
                </Link>
              ),
            },
            {
              id: 'region',
              header: 'AWS Region',
              cell: (b) => regionLabel(b.region),
            },
            {
              id: 'createdAt',
              header: 'Creation date',
              cell: (b) =>
                b.createdAt ? new Date(b.createdAt).toLocaleString() : '—',
            },
          ]}
          items={buckets}
          empty={
            <Box textAlign="center" color="inherit">
              <Box variant="strong">No buckets</Box>
              <Box variant="p" color="inherit">
                You don&apos;t have any buckets.
              </Box>
              <Button onClick={onCreate}>Create bucket</Button>
            </Box>
          }
        />
      </SpaceBetween>
    </ContentLayout>
  );
}
