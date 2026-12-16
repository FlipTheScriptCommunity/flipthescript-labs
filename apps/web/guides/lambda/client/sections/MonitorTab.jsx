import React, { useCallback, useEffect, useState } from 'react';
import Container from '@cloudscape-design/components/container';
import Header from '@cloudscape-design/components/header';
import Button from '@cloudscape-design/components/button';
import Box from '@cloudscape-design/components/box';
import Alert from '@cloudscape-design/components/alert';
import { flociRecentLogs, isNetworkError, describeError } from '../floci';

// Real mode only: the function's actual CloudWatch Logs from Floci — every
// invocation shows up here, whether it came from Test, the CLI, or an S3
// trigger firing because a file was uploaded.
export default function MonitorTab({ fn, active, onFlociLost }) {
  const [events, setEvents] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvents(await flociRecentLogs(fn));
    } catch (e) {
      if (isNetworkError(e)) onFlociLost();
      setError(describeError(e));
    } finally {
      setLoading(false);
    }
  }, [fn, onFlociLost]);

  // Refresh whenever the tab is opened.
  useEffect(() => {
    if (active) refresh();
  }, [active, refresh]);

  return (
    <Container
      header={
        <Header
          variant="h2"
          description={`Log events from the last hour in log group ${fn.logGroup}.`}
          actions={
            <Button iconName="refresh" loading={loading} onClick={refresh}>
              Refresh
            </Button>
          }
        >
          CloudWatch Logs
        </Header>
      }
    >
      {error && <Alert type="error">{error}</Alert>}
      {!error && events && events.length === 0 && (
        <Box color="text-body-secondary">
          No log events yet. Invoke your function — with Test, or by uploading a
          file to a bucket that triggers it — then choose Refresh.
        </Box>
      )}
      {!error && events && events.length > 0 && (
        <pre className="lambda-logs" dir="ltr">
          {events
            .map((e) => `${new Date(e.timestamp).toISOString()}  ${e.message}`)
            .join('\n')}
        </pre>
      )}
    </Container>
  );
}
