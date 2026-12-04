import { useEffect, useRef } from 'react';
import type { GraphNode } from '../types';

export interface ContextMenuItem {
  label: string;
  icon?: string;
  onClick: () => void;
  disabled?: boolean;
}

export interface NodeContextMenuProps {
  /** The node the menu is open for, or null to close. */
  node: GraphNode | null;
  /** Screen position of the menu. */
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

/**
 * Right-click context menu for graph nodes.
 *
 * Rendered as an absolutely-positioned HTML overlay (not SVG) so it can use
 * normal DOM styling and escape the graph's zoom transform.
 */
export function NodeContextMenu({ node, x, y, items, onClose }: NodeContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click / Escape
  useEffect(() => {
    if (!node) return;
    const onPointerDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [node, onClose]);

  if (!node) return null;

  // Keep menu within viewport
  const menuWidth = 200;
  const menuHeight = items.length * 36 + 8;
  const left = Math.min(x, window.innerWidth - menuWidth - 8);
  const top = Math.min(y, window.innerHeight - menuHeight - 8);

  return (
    <div
      ref={ref}
      style={{
        position: 'fixed',
        left,
        top,
        zIndex: 100,
        minWidth: menuWidth,
        background: 'rgba(24,24,27,0.95)',
        border: '1px solid rgba(255,255,255,0.15)',
        borderRadius: 8,
        boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        padding: 4,
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 13,
        color: '#e4e4e7',
      }}
    >
      <div style={{ padding: '6px 10px', fontSize: 11, color: '#71717a', borderBottom: '1px solid rgba(255,255,255,0.08)', marginBottom: 4 }}>
        {node.title}
      </div>
      {items.map((item, i) => (
        <button
          key={i}
          disabled={item.disabled}
          onClick={() => {
            item.onClick();
            onClose();
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            padding: '7px 10px',
            border: 'none',
            background: 'transparent',
            color: item.disabled ? '#52525b' : '#e4e4e7',
            cursor: item.disabled ? 'default' : 'pointer',
            borderRadius: 6,
            textAlign: 'left',
            fontSize: 13,
          }}
          onMouseEnter={(e) => {
            if (!item.disabled) e.currentTarget.style.background = 'rgba(59,130,246,0.2)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
          }}
        >
          {item.icon && <span style={{ width: 16, textAlign: 'center' }}>{item.icon}</span>}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}
