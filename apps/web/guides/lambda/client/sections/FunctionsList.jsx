import React, { useEffect, useState } from 'react';
import ButtonDropdown from '@cloudscape-design/components/button-dropdown';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import Table from '@cloudscape-design/components/table';
import Link from '@cloudscape-design/components/link';
import Button from '@cloudscape-design/components/button';
import Box from '@cloudscape-design/components/box';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Alert from '@cloudscape-design/components/alert';

// The Lambda console's "Functions" page. Select a function for Actions
// (View details, Delete), like the real console.
export default function FunctionsList({
  functions,
  loading,
  error,
  onOpen,
  onCreate,
  onRefresh,
  onDelete,
}) {
  const [selected, setSelected] = useState([]);
  useEffect(() => {
    setSelected((sel) =>
      sel.filter((f) => functions.some((x) => x.name === f.name)),
    );
  }, [functions]);
  const one = selected[0];

  return (
    <ContentLayout header={<Header variant="h1">Functions</Header>}>
      <SpaceBetween size="l">
        {error && <Alert type="error">{error}</Alert>}
        <Table
          loading={loading}
          loadingText="Loading functions"
          selectionType="single"
          selectedItems={selected}
          onSelectionChange={(e) => setSelected(e.detail.selectedItems)}
          trackBy="name"
          header={
            <Header
              variant="h2"
              counter={loading ? undefined : `(${functions.length})`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button
                    iconName="refresh"
                    ariaLabel="Refresh"
                    onClick={onRefresh}
                  />
                  <ButtonDropdown
                    disabled={!one}
                    items={[
                      { id: 'view', text: 'View details' },
                      { id: 'delete', text: 'Delete' },
                    ]}
                    onItemClick={(e) => {
                      if (e.detail.id === 'view') onOpen(one);
                      if (e.detail.id === 'delete') onDelete(one.name);
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                  <Button variant="primary" onClick={onCreate}>
                    Create function
                  </Button>
                </SpaceBetween>
              }
            >
              Functions
            </Header>
          }
          columnDefinitions={[
            {
              id: 'name',
              header: 'Function name',
              cell: (f) => (
                <Link
                  href="#"
                  onFollow={(e) => {
                    e.preventDefault();
                    onOpen(f);
                  }}
                >
                  {f.name}
                </Link>
              ),
            },
            { id: 'packageType', header: 'Package type', cell: () => 'Zip' },
            { id: 'runtime', header: 'Runtime', cell: (f) => f.runtimeLabel },
            {
              id: 'lastModified',
              header: 'Last modified',
              cell: (f) =>
                f.lastModified
                  ? new Date(f.lastModified).toLocaleString()
                  : '—',
            },
          ]}
          items={functions}
          empty={
            <Box textAlign="center" color="inherit">
              <Box variant="strong">No functions</Box>
              <Box variant="p" color="inherit">
                There is no data to display.
              </Box>
              <Button onClick={onCreate}>Create function</Button>
            </Box>
          }
        />
      </SpaceBetween>
    </ContentLayout>
  );
}
