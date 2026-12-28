import React, { useEffect, useState } from 'react';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import Table from '@cloudscape-design/components/table';
import Link from '@cloudscape-design/components/link';
import Button from '@cloudscape-design/components/button';
import ButtonDropdown from '@cloudscape-design/components/button-dropdown';
import Box from '@cloudscape-design/components/box';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Alert from '@cloudscape-design/components/alert';
import StatusIndicator from '@cloudscape-design/components/status-indicator';

export const STATE_INDICATOR = {
  pending: 'pending',
  running: 'success',
  stopping: 'pending',
  stopped: 'stopped',
  'shutting-down': 'pending',
  terminated: 'stopped',
};

export function InstanceState({ state }) {
  return (
    <StatusIndicator type={STATE_INDICATOR[state] || 'info'}>
      {state.charAt(0).toUpperCase() + state.slice(1)}
    </StatusIndicator>
  );
}

// The console's Instances page: select one for Connect, Instance state and
// Actions, like the real console.
export default function InstancesList({
  instances,
  loading,
  error,
  real,
  onOpen,
  onLaunch,
  onRefresh,
  onConnect,
  onState,
  onModifyRole,
}) {
  const [selected, setSelected] = useState([]);
  useEffect(() => {
    setSelected((sel) =>
      instances.filter((i) => sel.some((s) => s.id === i.id)),
    );
  }, [instances]);
  const one = selected[0];
  const live = one && one.state !== 'terminated';

  return (
    <ContentLayout header={<Header variant="h1">Instances</Header>}>
      <SpaceBetween size="l">
        {error && <Alert type="error">{error}</Alert>}
        <Table
          loading={loading}
          loadingText="Loading instances"
          selectionType="single"
          selectedItems={selected}
          onSelectionChange={(e) => setSelected(e.detail.selectedItems)}
          trackBy="id"
          header={
            <Header
              variant="h2"
              counter={loading ? undefined : `(${instances.length})`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button
                    iconName="refresh"
                    ariaLabel="Refresh"
                    onClick={onRefresh}
                  />
                  <Button
                    disabled={!one || one.state !== 'running'}
                    onClick={() => onConnect(one)}
                  >
                    Connect
                  </Button>
                  <ButtonDropdown
                    disabled={!live}
                    items={[
                      {
                        id: 'stop',
                        text: 'Stop instance',
                        disabled: one?.state !== 'running',
                      },
                      {
                        id: 'start',
                        text: 'Start instance',
                        disabled: one?.state !== 'stopped',
                      },
                      {
                        id: 'reboot',
                        text: 'Reboot instance',
                        disabled: one?.state !== 'running',
                      },
                      { id: 'terminate', text: 'Terminate (delete) instance' },
                    ]}
                    onItemClick={(e) => onState(one, e.detail.id)}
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
                      if (e.detail.id === 'modify-role') onModifyRole(one);
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                  <Button variant="primary" onClick={onLaunch}>
                    Launch instances
                  </Button>
                </SpaceBetween>
              }
            >
              Instances
            </Header>
          }
          columnDefinitions={[
            { id: 'name', header: 'Name', cell: (i) => i.name || '-' },
            {
              id: 'id',
              header: 'Instance ID',
              cell: (i) => (
                <Link
                  href="#"
                  onFollow={(e) => {
                    e.preventDefault();
                    onOpen(i);
                  }}
                >
                  {i.id}
                </Link>
              ),
            },
            {
              id: 'state',
              header: 'Instance state',
              cell: (i) => <InstanceState state={i.state} />,
            },
            { id: 'type', header: 'Instance type', cell: (i) => i.type },
            { id: 'az', header: 'Availability Zone', cell: (i) => i.az },
            { id: 'iam', header: 'IAM role', cell: (i) => i.iamProfile || '-' },
            {
              id: 'publicIp',
              header: 'Public IPv4 address',
              cell: (i) => i.publicIp,
            },
          ]}
          items={instances}
          empty={
            <Box textAlign="center" color="inherit">
              <Box variant="strong">No instances</Box>
              <Box variant="p" color="inherit">
                You do not have any instances in this region.
              </Box>
              <Button onClick={onLaunch}>Launch instances</Button>
            </Box>
          }
        />
      </SpaceBetween>
    </ContentLayout>
  );
}
