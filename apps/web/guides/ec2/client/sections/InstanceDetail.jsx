import React, { useState } from 'react';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import Container from '@cloudscape-design/components/container';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import Tabs from '@cloudscape-design/components/tabs';
import Table from '@cloudscape-design/components/table';
import Button from '@cloudscape-design/components/button';
import ButtonDropdown from '@cloudscape-design/components/button-dropdown';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Box from '@cloudscape-design/components/box';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import { InstanceState } from './InstancesList';

const copyable = (text) =>
  text && text !== '-' ? (
    <CopyToClipboard
      variant="inline"
      textToCopy={text}
      copySuccessText="Copied"
      copyErrorText="Failed to copy"
    />
  ) : (
    '-'
  );

// An instance's page: summary, then Details | Security tabs.
export default function InstanceDetail({
  instance,
  real,
  onRefresh,
  onConnect,
  onState,
  onModifyRole,
}) {
  const [tab, setTab] = useState('details');
  const live = instance.state !== 'terminated';
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description={instance.name ? `(${instance.name})` : undefined}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                iconName="refresh"
                ariaLabel="Refresh"
                onClick={onRefresh}
              />
              <Button
                disabled={instance.state !== 'running'}
                onClick={onConnect}
              >
                Connect
              </Button>
              <ButtonDropdown
                disabled={!live}
                items={[
                  {
                    id: 'stop',
                    text: 'Stop instance',
                    disabled: instance.state !== 'running',
                  },
                  {
                    id: 'start',
                    text: 'Start instance',
                    disabled: instance.state !== 'stopped',
                  },
                  {
                    id: 'reboot',
                    text: 'Reboot instance',
                    disabled: instance.state !== 'running',
                  },
                  { id: 'terminate', text: 'Terminate (delete) instance' },
                ]}
                onItemClick={(e) => onState(e.detail.id)}
              >
                Instance state
              </ButtonDropdown>
              <ButtonDropdown
                disabled={!live}
                items={[
                  {
                    id: 'security',
                    text: 'Security',
                    items: [
                      {
                        id: 'modify-role',
                        text: 'Modify IAM role',
                        disabled: !real,
                        disabledReason: 'Needs real mode (Floci)',
                      },
                    ],
                  },
                ]}
                onItemClick={(e) => {
                  if (e.detail.id === 'modify-role') onModifyRole();
                }}
              >
                Actions
              </ButtonDropdown>
            </SpaceBetween>
          }
        >
          Instance summary for {instance.id}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container>
          <KeyValuePairs
            columns={3}
            items={[
              { label: 'Instance ID', value: copyable(instance.id) },
              { label: 'Public IPv4 address', value: instance.publicIp },
              { label: 'Private IPv4 addresses', value: instance.privateIp },
              {
                label: 'Instance state',
                value: <InstanceState state={instance.state} />,
              },
              { label: 'Instance type', value: instance.type },
              { label: 'IAM Role', value: instance.iamProfile || '-' },
            ]}
          />
        </Container>

        <Tabs
          activeTabId={tab}
          onChange={(e) => setTab(e.detail.activeTabId)}
          tabs={[
            {
              id: 'details',
              label: 'Details',
              content: (
                <Container
                  header={<Header variant="h2">Instance details</Header>}
                >
                  <KeyValuePairs
                    columns={3}
                    items={[
                      { label: 'AMI ID', value: instance.imageId },
                      {
                        label: 'Key pair assigned at launch',
                        value: instance.keyName,
                      },
                      { label: 'Availability Zone', value: instance.az },
                      {
                        label: 'Launch time',
                        value: instance.launchedAt
                          ? new Date(instance.launchedAt).toLocaleString()
                          : '-',
                      },
                      {
                        label: 'IMDSv2',
                        value:
                          instance.imdsTokens === 'required'
                            ? 'Required'
                            : 'Optional',
                      },
                      { label: 'Name', value: instance.name || '-' },
                    ]}
                  />
                </Container>
              ),
            },
            {
              id: 'security',
              label: 'Security',
              content: (
                <SpaceBetween size="l">
                  <Container
                    header={<Header variant="h2">Security details</Header>}
                  >
                    <KeyValuePairs
                      columns={2}
                      items={[
                        {
                          label: 'IAM Role',
                          value: instance.iamProfile || '-',
                        },
                        {
                          label: 'Security groups',
                          value:
                            (instance.securityGroups || [])
                              .map((g) => `${g.id} (${g.name})`)
                              .join(', ') || '-',
                        },
                      ]}
                    />
                  </Container>
                  <Table
                    header={
                      <Header
                        variant="h2"
                        counter={`(${(instance.inboundRules || []).length})`}
                      >
                        Inbound rules
                      </Header>
                    }
                    columnDefinitions={[
                      {
                        id: 'group',
                        header: 'Security group',
                        cell: (r) => r.group,
                      },
                      {
                        id: 'ports',
                        header: 'Port range',
                        cell: (r) => r.ports,
                      },
                      {
                        id: 'protocol',
                        header: 'Protocol',
                        cell: (r) => r.protocol,
                      },
                      { id: 'source', header: 'Source', cell: (r) => r.source },
                    ]}
                    items={instance.inboundRules || []}
                    empty={
                      <Box color="inherit">
                        No inbound rules: nothing can connect to this instance
                        from outside.
                      </Box>
                    }
                  />
                </SpaceBetween>
              ),
            },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}
