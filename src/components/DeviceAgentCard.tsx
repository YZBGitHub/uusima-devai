import React from 'react';
import { ArrowUpRight, Cpu, User } from 'lucide-react';
import { formatOpenCount, getAgentOpenCount, type HardwareAgentItem } from '../data/agents';
import { cn } from '../lib/utils';

interface DeviceAgentCardProps {
  agent: HardwareAgentItem;
  onLaunch: (agent: HardwareAgentItem) => void;
  variant?: 'featured' | 'catalog';
}

/** One native button makes the entire card available to pointer and keyboard users. */
export default function DeviceAgentCard({ agent, onLaunch, variant = 'catalog' }: DeviceAgentCardProps) {
  const featured = variant === 'featured';
  const action = featured ? '立即体验' : '开启智能体';

  return (
    <button
      type="button"
      className={cn('device-card group', featured && 'device-card-featured')}
      onClick={() => onLaunch(agent)}
      aria-label={`${action}：${agent.name}`}
    >
      <span className="device-card-media">
        <span className="device-card-badge">
          {featured ? agent.industry : agent.type === 'system' ? '系统发布' : '用户发布'}
        </span>
        <img
          src={featured ? agent.deviceImage : agent.image}
          alt={agent.name}
          width={480}
          height={320}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(event) => {
            const target = event.currentTarget;
            if (agent.deviceImage && target.getAttribute('src') !== agent.deviceImage) {
              target.src = agent.deviceImage;
            }
          }}
        />
      </span>
      <span className="device-card-content">
        <span className="device-card-model">{featured ? agent.shortTitle || agent.model : agent.model}</span>
        <span className="device-card-title" title={agent.name}>{agent.name}</span>
        <span className="device-card-description" title={agent.desc}>{agent.desc}</span>
        <span className="device-card-footer">
          <span className="device-card-meta">
            {featured ? (
              <span className="tabular-nums">{formatOpenCount(getAgentOpenCount(agent))} 次打开</span>
            ) : (
              <><Cpu size={13} aria-hidden="true" /><span>{agent.industry}</span></>
            )}
          </span>
          <span className="device-card-action">{action}<ArrowUpRight size={14} aria-hidden="true" /></span>
        </span>
        {featured && <span className="device-card-port" title={agent.port}>{agent.port}</span>}
        {!featured && agent.type === 'custom' && (
          <span className="device-card-author"><User size={12} aria-hidden="true" />{agent.author}</span>
        )}
      </span>
    </button>
  );
}
