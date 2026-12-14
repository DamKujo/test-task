import { Button, Group, Progress } from '@mantine/core';

interface DownloadProgressProps {
  /** The share done, from 0 to 1, or `null` for a striped bar while the progress is unknown. */
  progress: number | null;
  onCancel: () => void;
}

export function DownloadProgress({ progress, onCancel }: DownloadProgressProps) {
  const unknown = progress === null;
  return (
    <Group gap="sm" wrap="nowrap">
      <Progress
        aria-label="Ход скачивания"
        value={unknown ? 100 : Math.round(progress * 100)}
        striped={unknown}
        animated={unknown}
        style={{ flex: 1 }}
      />
      <Button variant="default" size="xs" onClick={onCancel}>
        Отмена
      </Button>
    </Group>
  );
}
