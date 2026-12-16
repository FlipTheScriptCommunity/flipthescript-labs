import React, { useEffect, useMemo, useState } from 'react';
import Table from '@cloudscape-design/components/table';
import Header from '@cloudscape-design/components/header';
import TextFilter from '@cloudscape-design/components/text-filter';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import Link from '@cloudscape-design/components/link';
import Box from '@cloudscape-design/components/box';
import Alert from '@cloudscape-design/components/alert';

export const formatDate = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} hours ago`;
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
};

// IAM → Roles. Select a role to delete it, or open it by name.
export default function RolesList({
  roles,
  loading,
  error,
  real,
  onOpen,
  onCreate,
  onDelete,
  onRefresh,
}) {
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState([]);
  useEffect(() => {
    setSelected((sel) =>
      roles.filter((r) => sel.some((s) => s.name === r.name)),
    );
  }, [roles]);

  const items = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? roles.filter((r) => r.name.toLowerCase().includes(q)) : roles;
  }, [roles, filter]);

  return (
    <SpaceBetween size="m">
      {error && (
        <Alert type="error" header="Could not load roles">
          {error}
        </Alert>
      )}
      <Table
        variant="full-page"
        items={items}
        trackBy="name"
        loading={loading}
        loadingText="Loading roles"
        selectionType="single"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        ariaLabels={{
          selectionGroupLabel: 'Roles',
          itemSelectionLabel: (_, r) => r.name,
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${roles.length})`}
            description="An IAM role is an identity you can create that has specific permissions with credentials that are valid for short durations. Roles can be assumed by entities that you trust."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                {real && (
                  <Button
                    iconName="refresh"
                    ariaLabel="Refresh"
                    onClick={onRefresh}
                  />
                )}
                <Button
                  disabled={!selected.length}
                  onClick={() => onDelete(selected[0])}
                >
                  Delete
                </Button>
                <Button variant="primary" onClick={onCreate}>
                  Create role
                </Button>
              </SpaceBetween>
            }
          >
            Roles
          </Header>
        }
        filter={
          <TextFilter
            filteringText={filter}
            filteringPlaceholder="Search"
            onChange={({ detail }) => setFilter(detail.filteringText)}
          />
        }
        columnDefinitions={[
          {
            id: 'name',
            header: 'Role name',
            cell: (r) => (
              <Link
                href="#"
                onFollow={(e) => {
                  e.preventDefault();
                  onOpen(r.name);
                }}
              >
                {r.name}
              </Link>
            ),
          },
          {
            id: 'trusted',
            header: 'Trusted entities',
            cell: (r) => r.trustedEntities,
          },
          {
            id: 'created',
            header: 'Creation time',
            cell: (r) => formatDate(r.createdAt),
          },
        ]}
        empty={
          <Box textAlign="center" color="inherit" padding="l">
            <SpaceBetween size="s">
              <b>No roles</b>
              <span>No roles to display.</span>
              <Button onClick={onCreate}>Create role</Button>
            </SpaceBetween>
          </Box>
        }
      />
    </SpaceBetween>
  );
}
