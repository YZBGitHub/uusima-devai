import type { McpToolItem } from '../lib/mcpTemplates';
import { getAgentToolSourceLabel } from '../lib/agentToolPresentation';
import { cn } from '../lib/utils';

export default function AgentToolSourceBadge({ tool }: { tool: McpToolItem }) {
  const label = getAgentToolSourceLabel(tool);
  return (
    <span
      aria-label="工具来源"
      className={cn(
        'inline-flex w-fit shrink-0 items-center rounded-md px-1.5 py-0.5 text-xs font-medium',
        label === '系统工具' ? 'bg-blue-50 text-blue-700' : 'bg-purple-50 text-purple-700'
      )}
    >
      {label}
    </span>
  );
}
