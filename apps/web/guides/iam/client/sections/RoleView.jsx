import React, { useEffect, useState } from 'react';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import Container from '@cloudscape-design/components/container';
import ColumnLayout from '@cloudscape-design/components/column-layout';
import Box from '@cloudscape-design/components/box';
import Tabs from '@cloudscape-design/components/tabs';
import Table from '@cloudscape-design/components/table';
import Button from '@cloudscape-design/components/button';
import ButtonDropdown from '@cloudscape-design/components/button-dropdown';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Link from '@cloudscape-design/components/link';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import { JsonBlock } from './CreateRole';
import { formatDate } from './RolesList';

const Field = ({ label, children }) => (
  <div>
    <Box variant="awsui-key-label">{label}</Box>
    <div>{children}</div>
  </div>
);

const Copyable = ({ text }) =>
  text ? (
    <CopyToClipboard
      variant="inline"
      textToCopy={text}
      copySuccessText="Copied"
      copyErrorText="Failed to copy"
    />
  ) : (
    '-'
  );

// One role: summary, Permissions (attached + inline policies), Trust relationships.
export default function RoleView({
  role,
  real,
  onDelete,
  onRefresh,
  onAttach,
  onCreateInline,
  onEditInline,
  onRemove,
}) {
  const [tab, setTab] = useState('permissions');
  const [selected, setSelected] = useState([]);
  useEffect(() => setSelected([]), [role]);

  const policies = [
    ...role.managed.map((p) => ({ ...p, key: p.arn, inline: false })),
    ...role.inline.map((p) => ({
      ...p,
      key: `inline:${p.name}`,
      type: 'Customer inline',
      inline: true,
    })),
  ];

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description={role.description || undefined}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              {real && (
                <Button
                  iconName="refresh"
                  ariaLabel="Refresh"
                  onClick={onRefresh}
                />
              )}
              <Button onClick={onDelete}>Delete</Button>
            </SpaceBetween>
          }
        >
          {role.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Summary</Header>}>
          <ColumnLayout columns={3} variant="text-grid">
            <Field label="Creation date">{formatDate(role.createdAt)}</Field>
            <Field label="ARN">
              <Copyable text={role.arn} />
            </Field>
            <Field label="Instance profile ARN">
              <Copyable text={role.instanceProfiles[0]?.arn} />
            </Field>
            <Field label="Last activity">-</Field>
            <Field label="Maximum session duration">
              {Math.round((role.maxSessionDuration || 3600) / 3600)} hour
            </Field>
            <Field label="Trusted entities">{role.trustedEntities}</Field>
          </ColumnLayout>
        </Container>

        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          tabs={[
            {
              id: 'permissions',
              label: 'Permissions',
              content: (
                <Table
                  variant="container"
                  items={policies}
                  trackBy="key"
                  selectionType="multi"
                  selectedItems={selected}
                  onSelectionChange={({ detail }) =>
                    setSelected(detail.selectedItems)
                  }
                  ariaLabels={{
                    selectionGroupLabel: 'Policies',
                    itemSelectionLabel: (_, p) => p.name,
                    allItemsSelectionLabel: () => 'Select all',
                  }}
                  header={
                    <Header
                      counter={`(${policies.length})`}
                      description="You can attach up to 10 managed policies."
                      actions={
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button
                            disabled={!selected.length}
                            onClick={() => onRemove(selected)}
                          >
                            Remove
                          </Button>
                          <ButtonDropdown
                            variant="primary"
                            onItemClick={({ detail }) =>
                              detail.id === 'attach'
                                ? onAttach()
                                : onCreateInline()
                            }
                            items={[
                              { id: 'attach', text: 'Attach policies' },
                              { id: 'inline', text: 'Create inline policy' },
                            ]}
                          >
                            Add permissions
                          </ButtonDropdown>
                        </SpaceBetween>
                      }
                    >
                      Permissions policies
                    </Header>
                  }
                  columnDefinitions={[
                    {
                      id: 'name',
                      header: 'Policy name',
                      cell: (p) =>
                        p.inline ? (
                          <Link
                            href="#"
                            onFollow={(e) => {
                              e.preventDefault();
                              onEditInline(p);
                            }}
                          >
                            {p.name}
                          </Link>
                        ) : (
                          p.name
                        ),
                    },
                    { id: 'type', header: 'Type', cell: (p) => p.type },
                    {
                      id: 'via',
                      header: 'Attached entities',
                      cell: (p) => (p.inline ? '-' : '1'),
                    },
                  ]}
                  empty={
                    <Box textAlign="center" color="inherit" padding="s">
                      <SpaceBetween size="xs">
                        <b>No permissions policies</b>
                        <span>
                          This role can't do anything yet. Use Add permissions
                          to attach a policy or create an inline one.
                        </span>
                      </SpaceBetween>
                    </Box>
                  }
                />
              ),
            },
            {
              id: 'trust',
              label: 'Trust relationships',
              content: (
                <Container
                  header={
                    <Header
                      variant="h2"
                      description="Entities that can assume this role under specified conditions."
                    >
                      Trusted entities
                    </Header>
                  }
                >
                  <JsonBlock value={role.trustPolicy} />
                </Container>
              ),
            },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}
