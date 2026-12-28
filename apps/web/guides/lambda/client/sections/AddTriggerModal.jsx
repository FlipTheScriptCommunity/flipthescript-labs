import React, { useEffect, useState } from 'react';
import Modal from '@cloudscape-design/components/modal';
import Box from '@cloudscape-design/components/box';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import FormField from '@cloudscape-design/components/form-field';
import Select from '@cloudscape-design/components/select';
import Input from '@cloudscape-design/components/input';
import Checkbox from '@cloudscape-design/components/checkbox';
import Alert from '@cloudscape-design/components/alert';
import {
  flociListBuckets,
  flociAddS3Trigger,
  isNetworkError,
  describeError,
} from '../floci';

// "Add trigger" — only available in real mode (Floci connected), where the
// buckets listed are the student's real buckets in Floci, including any made
// in the S3 guide. Mirrors the real console's S3 trigger form.

const UNAVAILABLE = 'Not available in this guide';
const SOURCES = [
  { value: 's3', label: 'S3' },
  {
    value: 'apigateway',
    label: 'API Gateway',
    disabled: true,
    description: UNAVAILABLE,
  },
  {
    value: 'eventbridge',
    label: 'EventBridge (CloudWatch Events)',
    disabled: true,
    description: UNAVAILABLE,
  },
  { value: 'sqs', label: 'SQS', disabled: true, description: UNAVAILABLE },
  {
    value: 'dynamodb',
    label: 'DynamoDB',
    disabled: true,
    description: UNAVAILABLE,
  },
];

const EVENT_TYPES = [
  { value: 's3:ObjectCreated:*', label: 'All object create events' },
  { value: 's3:ObjectCreated:Put', label: 'PUT' },
  { value: 's3:ObjectCreated:Post', label: 'POST' },
  { value: 's3:ObjectCreated:Copy', label: 'COPY' },
  { value: 's3:ObjectRemoved:*', label: 'All object delete events' },
];

export default function AddTriggerModal({
  fn,
  visible,
  onDismiss,
  onAdded,
  onFlociLost,
}) {
  const [buckets, setBuckets] = useState(null); // null = loading
  const [loadError, setLoadError] = useState(null);
  const [bucket, setBucket] = useState(null);
  const [eventType, setEventType] = useState(EVENT_TYPES[0]);
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!visible) return;
    setBuckets(null);
    setLoadError(null);
    setError(null);
    flociListBuckets(fn.region)
      .then(setBuckets)
      .catch((e) => {
        if (isNetworkError(e)) onFlociLost();
        setLoadError(describeError(e));
        setBuckets([]);
      });
    // Reload the list each time the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const add = async () => {
    setAdding(true);
    setError(null);
    try {
      const trigger = {
        bucket: bucket.value,
        events: [eventType.value],
        eventLabel: eventType.label,
        prefix: prefix.trim(),
        suffix: suffix.trim(),
      };
      const { id } = await flociAddS3Trigger(fn, trigger);
      onAdded({ ...trigger, id });
      setBucket(null);
      setPrefix('');
      setSuffix('');
      setAcknowledged(false);
    } catch (e) {
      if (isNetworkError(e)) onFlociLost();
      setError(describeError(e));
    } finally {
      setAdding(false);
    }
  };

  return (
    <Modal
      visible={visible}
      onDismiss={onDismiss}
      size="medium"
      header="Add trigger"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onDismiss}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={adding}
              disabled={!bucket || !acknowledged}
              onClick={add}
            >
              Add
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="l">
        <FormField label="Trigger configuration" description="Select a source">
          <Select
            selectedOption={SOURCES[0]}
            options={SOURCES}
            onChange={() => undefined}
          />
        </FormField>

        <FormField
          label="Bucket"
          description="Choose or enter the S3 bucket that serves as the event source. The bucket must be in the same region as the function."
          errorText={loadError}
        >
          <Select
            selectedOption={bucket}
            onChange={(e) => setBucket(e.detail.selectedOption)}
            options={(buckets || []).map((name) => ({
              value: name,
              label: `s3/${name}`,
            }))}
            placeholder="s3/bucket-name"
            statusType={buckets === null ? 'loading' : 'finished'}
            loadingText="Loading buckets"
            empty="No buckets found. Create one in the S3 guide first."
            filteringType="auto"
          />
        </FormField>

        <FormField
          label="Event types"
          description="Select the events that you want to have trigger the Lambda function."
        >
          <Select
            selectedOption={eventType}
            onChange={(e) => setEventType(e.detail.selectedOption)}
            options={EVENT_TYPES}
          />
        </FormField>

        <FormField
          label={
            <span>
              Prefix - <i>optional</i>
            </span>
          }
          description="Enter a single optional prefix to limit the notifications to objects with keys that start with matching characters."
        >
          <Input
            value={prefix}
            onChange={(e) => setPrefix(e.detail.value)}
            placeholder="e.g. images/"
            nativeInputAttributes={{ dir: 'ltr' }}
          />
        </FormField>

        <FormField
          label={
            <span>
              Suffix - <i>optional</i>
            </span>
          }
          description="Enter a single optional suffix to limit the notifications to objects with keys that end with matching characters."
        >
          <Input
            value={suffix}
            onChange={(e) => setSuffix(e.detail.value)}
            placeholder="e.g. .jpg"
            nativeInputAttributes={{ dir: 'ltr' }}
          />
        </FormField>

        <FormField label="Recursive invocation">
          <Checkbox
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.detail.checked)}
          >
            I acknowledge that using the same S3 bucket for both input and
            output is not recommended and that this configuration can cause
            recursive invocations, increased Lambda usage, and increased costs.
          </Checkbox>
        </FormField>

        <Box variant="small" color="text-body-secondary">
          Lambda will add the necessary permissions for Amazon S3 to invoke your
          Lambda function from this trigger.
        </Box>

        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}
