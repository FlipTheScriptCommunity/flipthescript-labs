import React, { useMemo, useState } from 'react';
import Table from '@cloudscape-design/components/table';
import Header from '@cloudscape-design/components/header';
import TextFilter from '@cloudscape-design/components/text-filter';
import Pagination from '@cloudscape-design/components/pagination';
import Box from '@cloudscape-design/components/box';
import Select from '@cloudscape-design/components/select';
import SpaceBetween from '@cloudscape-design/components/space-between';

const PAGE_SIZE = 15;
const TYPES = [
  { value: 'all', label: 'All types' },
  { value: 'AWS managed', label: 'AWS managed' },
  { value: 'Customer managed', label: 'Customer managed' },
];

// "Permissions policies": search the account's attachable policies and tick
// the ones to attach. Used by Create role (step 2) and by Attach policies.
export default function PolicyPicker({
  policies,
  loading,
  error,
  selected,
  onChange,
  exclude = [],
  title = 'Permissions policies',
  description = 'Choose one or more policies to attach to your new role.',
}) {
  const [filter, setFilter] = useState('');
  const [type, setType] = useState(TYPES[0]);
  const [page, setPage] = useState(1);

  const available = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (policies || []).filter(
      (p) =>
        !exclude.includes(p.arn) &&
        (type.value === 'all' || p.type === type.value) &&
        (!q || p.name.toLowerCase().includes(q)),
    );
  }, [policies, exclude, filter, type]);

  const pages = Math.max(1, Math.ceil(available.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const items = available.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const selectedItems = (policies || []).filter((p) =>
    selected.includes(p.arn),
  );

  return (
    <Table
      variant="container"
      items={items}
      trackBy="arn"
      loading={loading}
      loadingText="Loading policies"
      selectionType="multi"
      selectedItems={selectedItems}
      onSelectionChange={({ detail }) => {
        // Selection outside this page (or this search) is kept.
        const onPage = new Set(items.map((i) => i.arn));
        const kept = selected.filter((arn) => !onPage.has(arn));
        onChange([...kept, ...detail.selectedItems.map((i) => i.arn)]);
      }}
      ariaLabels={{
        selectionGroupLabel: 'Policies',
        itemSelectionLabel: (_, item) => item.name,
        allItemsSelectionLabel: () => 'Select all on page',
      }}
      header={
        <Header
          counter={`(${selected.length}/${(policies || []).length - exclude.length})`}
          description={description}
        >
          {title}
        </Header>
      }
      filter={
        <SpaceBetween direction="horizontal" size="xs">
          <div style={{ minWidth: 280 }}>
            <TextFilter
              filteringText={filter}
              filteringPlaceholder="Filter by policy name"
              countText={`${available.length} matches`}
              onChange={({ detail }) => {
                setFilter(detail.filteringText);
                setPage(1);
              }}
            />
          </div>
          <Select
            selectedOption={type}
            options={TYPES}
            onChange={({ detail }) => {
              setType(detail.selectedOption);
              setPage(1);
            }}
          />
        </SpaceBetween>
      }
      pagination={
        <Pagination
          currentPageIndex={current}
          pagesCount={pages}
          onChange={({ detail }) => setPage(detail.currentPageIndex)}
        />
      }
      columnDefinitions={[
        { id: 'name', header: 'Policy name', cell: (p) => p.name },
        { id: 'type', header: 'Type', cell: (p) => p.type },
        {
          id: 'description',
          header: 'Description',
          cell: (p) => p.description || '-',
          maxWidth: 420,
        },
      ]}
      empty={
        <Box textAlign="center" color="inherit" padding="s">
          {error ? `Could not load policies: ${error}` : 'No matching policies'}
        </Box>
      }
    />
  );
}
