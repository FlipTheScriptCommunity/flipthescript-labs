import React from 'react';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import Container from '@cloudscape-design/components/container';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';

// An object's page: the identifiers the console shows (S3 URI, ARN, ETag,
// URL) and the everyday actions. Open / Download need the real content, so
// they only work in real mode (Floci).
export default function ObjectDetail({
  bucket,
  object,
  objectUrl,
  real,
  onCopy,
  onDownload,
  onOpenContent,
  onDelete,
}) {
  const name = object.key.split('/').pop();
  const s3Uri = `s3://${bucket.name}/${object.key}`;
  const copyable = (text, label) => (
    <CopyToClipboard
      variant="inline"
      textToCopy={text}
      copySuccessText={`${label} copied`}
      copyErrorText={`${label} failed to copy`}
    />
  );
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={() => onCopy(s3Uri, 'S3 URI')}>
                Copy S3 URI
              </Button>
              <Button disabled={!real} onClick={() => onDownload(object)}>
                Download
              </Button>
              <Button
                disabled={!real}
                iconName="external"
                iconAlign="right"
                onClick={() => onOpenContent(object)}
              >
                Open
              </Button>
              <Button onClick={() => onDelete([{ ...object, kind: 'object' }])}>
                Delete
              </Button>
            </SpaceBetween>
          }
        >
          {name}
        </Header>
      }
    >
      <Container header={<Header variant="h2">Object overview</Header>}>
        <KeyValuePairs
          columns={2}
          items={[
            { label: 'AWS Region', value: bucket.region },
            { label: 'Key', value: object.key },
            {
              label: 'Last modified',
              value: new Date(object.uploadedAt).toLocaleString(),
            },
            { label: 'S3 URI', value: copyable(s3Uri, 'S3 URI') },
            { label: 'Size', value: object.sizeLabel },
            {
              label: 'Amazon Resource Name (ARN)',
              value: copyable(
                `arn:aws:s3:::${bucket.name}/${object.key}`,
                'ARN',
              ),
            },
            { label: 'Storage class', value: object.storageClass },
            { label: 'Entity tag (Etag)', value: object.etag || '-' },
            {
              label: 'Type',
              value: name.includes('.') ? name.split('.').pop() : '-',
            },
            { label: 'Object URL', value: copyable(objectUrl, 'Object URL') },
          ]}
        />
      </Container>
    </ContentLayout>
  );
}
