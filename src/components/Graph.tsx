import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as d3 from 'd3';
import type { GraphNode, GraphLink } from '../types';
import { computeGenerations, generationY, nodeYear, nodeX } from '../utils/layout';
import { NodeContextMenu, type ContextMenuItem } from './NodeContextMenu';

export interface GraphHandle {
  fitToView: () => void;
  centerOnNode: (nodeId: string | number, scale?: number) => void;
}

export interface GraphProps {
  nodes: GraphNode[];
  links: GraphLink[];
  width?: number;
  height?: number;
  selectedNode?: GraphNode | null;
  onNodeClick?: (event: MouseEvent, node: GraphNode) => void;
  onLinkClick?: (event: MouseEvent, link: GraphLink) => void;
  /** Build the context-menu items for a right-clicked node. */
  onNodeContextMenu?: (node: GraphNode) => ContextMenuItem[];
  /** Whether clicking a node would reveal a unit not already visible (drives the cue). */
  canExpand?: (node: GraphNode, visibleNodeIds: Set<string>) => boolean;
}

// Node colors: unit nodes are dark blue, person nodes blue (or teal when no photo)
function getNodeColor(kind: string | undefined, hasImage: boolean): string {
  if (kind === 'unit') return '#1e40af';
  if (hasImage) return '#3b82f6';
  return '#14b8a6';
}

/** Sanitize an id for use in SVG clipPath ids. */
const safeId = (id: string | number) => String(id).replace(/[^a-zA-Z0-9-_]/g, '_');

/**
 * Force-directed genealogy graph.
 *
 * Adapted from johndimm/Constellations' Graph.tsx: the D3 force simulation,
 * zoom/pan, drag, node/link rendering and fit-to-view are reused. The LLM
 * node-card content is simplified to a media-first person card.
 */
const Graph = forwardRef<GraphHandle, GraphProps>((props, ref) => {
  const {
    nodes,
    links,
    width = 0,
    height = 0,
    selectedNode = null,
    onNodeClick,
    onLinkClick,
    onNodeContextMenu,
    canExpand,
  } = props;

  const svgRef = useRef<SVGSVGElement>(null);
  const zoomGroupRef = useRef<SVGGElement>(null);
  const simulationRef = useRef<d3.Simulation<GraphNode, GraphLink> | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null);
  const [hoveredLinkId, setHoveredLinkId] = useState<string | number | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    node: GraphNode;
    x: number;
    y: number;
    items: ContextMenuItem[];
  } | null>(null);

  // Unified highlighting from either click (selectedNode prop) or internal focus
  const activeFocusNode = selectedNode;
  const focusId = activeFocusNode?.id;
  const focusExists = focusId ? nodes.some((n) => n.id === focusId) : false;
  const effectiveFocused = focusExists ? activeFocusNode : null;

  // ---- Drag helpers -----------------------------------------------------
  function dragstarted(event: d3.D3DragEvent<SVGGElement, GraphNode, GraphNode>, d: GraphNode) {
    if (!event.active) simulationRef.current?.alphaTarget(0.3).restart();
    d.fx = d.x;
    d.fy = d.y;
  }
  function dragged(event: d3.D3DragEvent<SVGGElement, GraphNode, GraphNode>, d: GraphNode) {
    d.fx = event.x;
    d.fy = event.y;
  }
  function dragended(event: d3.D3DragEvent<SVGGElement, GraphNode, GraphNode>, d: GraphNode) {
    if (!event.active) simulationRef.current?.alphaTarget(0);
    d.fx = null;
    d.fy = null;
  }

  // ---- Node dimensions --------------------------------------------------
  // Unit nodes are diamonds; person nodes are circles. All can carry a photo.
  const getNodeDimensions = (node: GraphNode): { w: number; h: number; r: number; type: string } => {
    if (node.kind === 'unit') return { w: 44, h: 44, r: 50, type: 'diamond' };
    return { w: 48, h: 48, r: 55, type: 'circle' };
  };

  const getNodeRadiusForBounds = (n: GraphNode) => {
    const dims = getNodeDimensions(n);
    return Math.max(dims.r, Math.max(dims.w, dims.h) / 2, 20);
  };

  const getNodeLayoutPos = (n: GraphNode): { x: number; y: number } | null => {
    if (n.x !== undefined && n.y !== undefined) return { x: n.x, y: n.y };
    return null;
  };

  // ---- Resize handling (declared early so fit/center can use it) --------
  const windowSize = useWindowSize();
  const effectiveWidth = width || windowSize.width;
  const effectiveHeight = height || windowSize.height;

  // ---- Fit graph to view ------------------------------------------------
  const fitGraphInView = () => {
    if (!svgRef.current || !zoomBehaviorRef.current || !nodes.length) return;
    const vw = effectiveWidth;
    const vh = effectiveHeight;
    const pad = Math.max(32, 0.04 * Math.min(vw, vh));
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let any = false;

    for (const n of nodes) {
      const p = getNodeLayoutPos(n);
      if (!p) continue;
      any = true;
      const r = getNodeRadiusForBounds(n);
      minX = Math.min(minX, p.x - r);
      maxX = Math.max(maxX, p.x + r);
      minY = Math.min(minY, p.y - r);
      maxY = Math.max(maxY, p.y + r);
    }
    if (!any || !Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) return;

    const graphW = Math.max(1, maxX - minX);
    const graphH = Math.max(1, maxY - minY);
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    let k = Math.min((vw - 2 * pad) / graphW, (vh - 2 * pad) / graphH);
    // Never zoom in past ~1.4× for a tiny graph (avoid "magnify one card")
    if (graphW < 0.4 * vw && graphH < 0.4 * vh) k = Math.min(k, 1.4);
    k = Math.min(4, Math.max(0.1, k));

    const svg = d3.select(svgRef.current);
    const transform = d3.zoomIdentity.translate(vw / 2, vh / 2).scale(k).translate(-midX, -midY);
    svg.transition().duration(800).call(zoomBehaviorRef.current.transform, transform);
  };

  const centerOnNode = (nodeId: string | number, scale?: number) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node || !svgRef.current || !zoomBehaviorRef.current) return;
    const currentTransform = d3.zoomTransform(svgRef.current);
    const targetX = node.fx ?? node.x ?? 0;
    const targetY = node.fy ?? node.y ?? 0;
    const k = scale ?? currentTransform.k;
    const transform = d3.zoomIdentity
      .translate(effectiveWidth / 2, effectiveHeight / 2)
      .scale(k)
      .translate(-targetX, -targetY);
    d3.select(svgRef.current).transition().duration(600).call(zoomBehaviorRef.current.transform, transform);
  };

  useImperativeHandle(ref, () => ({ fitToView: fitGraphInView, centerOnNode }));

  // ---- Initialize zoom + simulation on mount ----------------------------
  useEffect(() => {
    if (!svgRef.current || !zoomGroupRef.current) return;

    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 4])
      .on('zoom', (event) => {
        d3.select(zoomGroupRef.current).attr('transform', event.transform.toString());
      });
    zoomBehaviorRef.current = zoom;
    d3.select(svgRef.current).call(zoom).on('dblclick.zoom', null);

    if (!simulationRef.current) {
      simulationRef.current = d3.forceSimulation<GraphNode, GraphLink>(nodes)
        .force('link', d3.forceLink<GraphNode, GraphLink>(links).id((d) => String(d.id)).distance(100))
        .force('charge', d3.forceManyBody().strength(-300))
        .force('center', d3.forceCenter(width / 2, height / 2))
        .force('y', d3.forceY<GraphNode>(0).strength(0.08))
        .force('x', d3.forceX<GraphNode>(0).strength(0.04))
        .velocityDecay(0.6)
        .alphaDecay(0.02);
    }

    return () => {
      simulationRef.current?.stop();
      simulationRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Structural update: recompute links + nodes when data changes -----
  useEffect(() => {
    const sim = simulationRef.current;
    const container = zoomGroupRef.current;
    if (!sim || !container) return;

    // Validate links: drop any referencing missing nodes
    const nodeIdSet = new Set(nodes.map((n) => String(n.id)));
    const validLinks = links
      .map((link) => {
        const sId = typeof link.source === 'object' && link.source != null ? String(link.source.id) : String(link.source);
        const tId = typeof link.target === 'object' && link.target != null ? String(link.target.id) : String(link.target);
        return { link, sId, tId };
      })
      .filter(({ sId, tId }) => nodeIdSet.has(sId) && nodeIdSet.has(tId))
      .map(({ link, sId, tId }) => ({ ...link, source: sId, target: tId }));

    const d3Container = d3.select(container);

    // Update center force for new dimensions
    sim.force('center', d3.forceCenter(width / 2, height / 2));
    sim.nodes(nodes);
    sim.force('link', d3.forceLink<GraphNode, GraphLink>(validLinks).id((d) => String(d.id)).distance(100));

    // ---- Time-based layout: generation bands (y) + year ordering (x) ----
    // Root is the first person node (the seed). Compute generations via BFS.
    const rootNode = nodes.find((n) => n.kind === 'person');
    if (rootNode) {
      const gens = computeGenerations(nodes, validLinks, rootNode.id);
      const datedYears = nodes.map(nodeYear).filter((y) => y > 0).sort((a, b) => a - b);
      const minYear = datedYears.length ? datedYears[0] : 0;
      const maxYear = datedYears.length ? datedYears[datedYears.length - 1] : 0;
      // Median year: undated nodes cluster here instead of the range edge.
      const medianYear = datedYears.length
        ? datedYears[Math.floor(datedYears.length / 2)]
        : 0;
      // Adaptive span: wider for more nodes, capped to avoid extreme spread.
      const span = Math.min(1600, Math.max(400, nodes.length * 60));

      // Seed new nodes (no position yet) at their generation band + year slot
      // so the simulation starts near the correct time-disambiguated position.
      for (const n of nodes) {
        if (n.x === undefined || n.y === undefined) {
          const g = gens.get(String(n.id)) ?? 0;
          n.x = nodeX(n, minYear, maxYear, medianYear, span);
          n.y = generationY(g);
        }
      }

      sim.force(
        'y',
        d3
          .forceY<GraphNode>((d) => generationY(gens.get(String(d.id)) ?? 0))
          .strength(0.25),
      );
      sim.force(
        'x',
        d3
          .forceX<GraphNode>((d) => nodeX(d, minYear, maxYear, medianYear, span))
          .strength(0.08),
      );
    }

    // Wide invisible hit-area paths for forgiving link clicking
    const linkHitSel = d3Container.selectAll<SVGPathElement, GraphLink>('.link-hit').data(validLinks, (d) => d.id);
    linkHitSel.exit().remove();
    const linkHitEnter = linkHitSel
      .enter()
      .insert('path', '.node')
      .attr('class', 'link-hit')
      .attr('fill', 'none')
      .attr('stroke', 'transparent')
      .attr('stroke-opacity', 0)
      .attr('stroke-width', 14)
      .attr('stroke-linecap', 'round')
      .style('pointer-events', 'stroke');
    const linkHitMerged = linkHitSel.merge(linkHitEnter);

    // Visible links
    const linkSel = d3Container.selectAll<SVGPathElement, GraphLink>('.link').data(validLinks, (d) => d.id);
    linkSel.exit().remove();
    const linkEnter = linkSel
      .enter()
      .insert('path', '.node')
      .attr('class', 'link')
      .attr('fill', 'none')
      .attr('stroke', '#dc2626')
      .attr('stroke-opacity', 0.7)
      .attr('stroke-width', 3.5)
      .attr('stroke-linecap', 'round');
    const linkMerged = linkSel.merge(linkEnter);

    linkHitMerged
      .on('click', (event, d) => {
        event.stopPropagation();
        onLinkClick?.(event, d);
      })
      .on('mouseenter', (_event, d) => setHoveredLinkId(d.id))
      .on('mouseleave', () => setHoveredLinkId(null));

    // ---- Node elements ---------------------------------------------------
    const nodeSel = d3Container.selectAll<SVGGElement, GraphNode>('.node').data(nodes, (d) => d.id);
    nodeSel.exit().remove();

    const nodeEnter = nodeSel
      .enter()
      .append('g')
      .attr('class', 'node')
      .style('cursor', 'pointer')
      .call(
        d3
          .drag<SVGGElement, GraphNode>()
          .on('start', dragstarted)
          .on('drag', dragged)
          .on('end', dragended),
      );

    // Circle (person node)
    nodeEnter.append('circle').attr('class', 'node-circle');
    // Diamond (unit node)
    nodeEnter.append('path').attr('class', 'node-diamond');
    // Image (clipped to the node shape)
    nodeEnter.append('image');
    // Clip paths for image clipping (circle for persons, diamond for units)
    const clipDefs = nodeEnter.append('defs');
    const clipCircle = clipDefs.append('clipPath').attr('id', (d) => `clip-circle-${safeId(d.id)}`);
    clipCircle.append('circle');
    const clipDiamond = clipDefs.append('clipPath').attr('id', (d) => `clip-diamond-${safeId(d.id)}`);
    clipDiamond.append('path');
    // Label
    nodeEnter
      .append('text')
      .attr('class', 'node-label')
      .attr('text-anchor', 'middle')
      .attr('fill', '#fff')
      .attr('font-size', '10px');
    // Loading spinner group
    const spinnerGroup = nodeEnter.append('g').attr('class', 'spinner-group');
    spinnerGroup.append('circle').attr('r', 8).attr('fill', 'none').attr('stroke', '#fff').attr('stroke-width', 2);

    // Expandable cue: a dashed rotating rim shown on person nodes that can
    // expand to reveal family units (Constellations-style "gear").
    const expandRim = nodeEnter.append('g').attr('class', 'expand-rim').style('display', 'none');
    expandRim.append('circle').attr('class', 'expand-rim-circle').attr('fill', 'none').attr('stroke', '#a78bfa').attr('stroke-width', 2.5).attr('stroke-dasharray', '6 8').attr('stroke-linecap', 'round');
    expandRim.append('animateTransform').attr('attributeName', 'transform').attr('type', 'rotate').attr('from', '0 0 0').attr('to', '360 0 0').attr('dur', '3s').attr('repeatCount', 'indefinite');

    nodeEnter
      .on('click', (event, d) => {
        event.stopPropagation();
        onNodeClick?.(event, d);
      })
      .on('contextmenu', (event, d) => {
        event.preventDefault();
        event.stopPropagation();
        if (!onNodeContextMenu) return;
        const items = onNodeContextMenu(d);
        setContextMenu({ node: d, x: event.clientX, y: event.clientY, items });
      })
      .on('mouseenter', (_event, d) => setHoveredNode(d))
      .on('mouseleave', () => setHoveredNode(null));

    const allNodes = nodeEnter.merge(nodeSel);

    // ---- Simulation tick: position links + nodes --------------------------
    sim.on('tick', () => {
      const linkPath = (d: GraphLink) => {
        const source = d.source as GraphNode;
        const target = d.target as GraphNode;
        if (!source || !target) return '';
        const sx = source.fx ?? source.x ?? 0;
        const sy = source.fy ?? source.y ?? 0;
        const tx = target.fx ?? target.x ?? 0;
        const ty = target.fy ?? target.y ?? 0;
        const dist = Math.sqrt((tx - sx) ** 2 + (ty - sy) ** 2);
        const midX = (sx + tx) / 2;
        const midY = (sy + ty) / 2 + dist * 0.15;
        return `M${sx},${sy} Q${midX},${midY} ${tx},${ty}`;
      };

      linkMerged.attr('d', linkPath);
      linkHitMerged.attr('d', linkPath);

      allNodes.attr('transform', (d) => {
        const x = d.fx ?? d.x ?? 0;
        const y = d.fy ?? d.y ?? 0;
        return `translate(${x},${y})`;
      });
    });

    // ---- Structural styling ----------------------------------------------
    allNodes.each(function (d) {
      const g = d3.select(this);
      const dims = getNodeDimensions(d);
      const isFocused = d.id === effectiveFocused?.id;

      g.style('opacity', d.isLoading ? 0.6 : 1);
      g.style('filter', isFocused ? 'drop-shadow(0 0 6px rgba(99,102,241,0.8))' : 'none');

      const hasImage = !!d.imageUrl;
      const color = getNodeColor(d.kind, hasImage);

      g.select<SVGCircleElement>('.node-circle').style('display', 'none');
      g.select<SVGPathElement>('.node-diamond').style('display', 'none');
      g.select('image').style('display', 'none');
      g.select('.spinner-group').style('display', 'none');

      // Expandable cue: show the rotating rim on person nodes that can expand
      // to reveal family units and haven't been expanded yet.
      const visibleIds = new Set(nodes.map((n) => String(n.id)));
      const showRim =
        d.kind === 'person' &&
        !d.expanded &&
        !d.isLoading &&
        (canExpand?.(d, visibleIds) ?? false);
      g.select('.expand-rim').style('display', showRim ? 'block' : 'none');
      if (showRim) {
        const r = dims.w / 2;
        g.select('.expand-rim-circle').attr('r', r + 6);
      }

      if (dims.type === 'diamond') {
        // Unit node: diamond shape, photo clipped inside if present
        const r = dims.w / 2;
        const dPath = `M0,${-r} L${r},0 L0,${r} L${-r},0 Z`;
        g.select<SVGPathElement>('.node-diamond')
          .style('display', 'block')
          .attr('d', dPath)
          .attr('fill', color)
          .attr('stroke', isFocused ? '#6366f1' : '#fff')
          .attr('stroke-width', isFocused ? 3 : 2);

        // Clip the image to the diamond shape
        g.select(`#clip-diamond-${safeId(d.id)}`).select('path').attr('d', dPath);
        g.select('image')
          .style('display', hasImage ? 'block' : 'none')
          .attr('href', d.imageUrl || '')
          .attr('x', -r)
          .attr('y', -r)
          .attr('width', r * 2)
          .attr('height', r * 2)
          .attr('preserveAspectRatio', 'xMidYMid slice')
          .attr('clip-path', `url(#clip-diamond-${safeId(d.id)})`);

        const labelText = g.select<SVGTextElement>('.node-label').style('display', 'block').text(null).attr('y', r + 15);
        wrapText(d.title, 90).forEach((line, i) =>
          labelText
            .append('tspan')
            .attr('x', 0)
            .attr('dy', i === 0 ? 0 : '1.2em')
            .style('font-size', '10px')
            .text(line),
        );
      } else {
        // Person node: circle, photo clipped inside if present
        const r = dims.w / 2;
        g.select<SVGCircleElement>('.node-circle')
          .style('display', 'block')
          .attr('r', r)
          .attr('fill', color)
          .attr('stroke', isFocused ? '#6366f1' : '#fff')
          .attr('stroke-width', isFocused ? 3 : 2);

        // Clip the image to the circle shape
        g.select(`#clip-circle-${safeId(d.id)}`).select('circle').attr('r', r);
        g.select('image')
          .style('display', hasImage ? 'block' : 'none')
          .attr('href', d.imageUrl || '')
          .attr('x', -r)
          .attr('y', -r)
          .attr('width', r * 2)
          .attr('height', r * 2)
          .attr('preserveAspectRatio', 'xMidYMid slice')
          .attr('clip-path', `url(#clip-circle-${safeId(d.id)})`);

        const labelText = g.select<SVGTextElement>('.node-label').style('display', 'block').text(null).attr('y', r + 15);
        wrapText(d.title, 90).forEach((line, i) =>
          labelText
            .append('tspan')
            .attr('x', 0)
            .attr('dy', i === 0 ? 0 : '1.2em')
            .style('font-size', '10px')
            .text(line),
        );
      }

      // Loading spinner
      const spinner = g.select('.spinner-group');
      if (d.isLoading) {
        spinner.style('display', 'block');
        spinner.attr('transform', 'translate(0,-20)');
      }
    });

    sim.alpha(0.3).restart();
  }, [nodes, links, width, height, onNodeClick, onLinkClick, effectiveFocused, hoveredNode, canExpand]);

  // ---- Link styling effect (does not restart simulation) -----------------
  useEffect(() => {
    if (!zoomGroupRef.current) return;
    const container = d3.select(zoomGroupRef.current);
    container
      .selectAll<SVGPathElement, GraphLink>('.link')
      .attr('stroke', (d) => (d.id === hoveredLinkId ? '#ef4444' : '#dc2626'))
      .attr('stroke-opacity', (d) => (d.id === hoveredLinkId ? 1 : 0.7))
      .attr('stroke-width', (d) => (d.id === hoveredLinkId ? 5 : 3.5));
  }, [hoveredLinkId]);

  // ---- Fit to view when the graph first gains nodes ----------------------
  const prevLen = useRef(0);
  useEffect(() => {
    if (nodes.length > 0 && prevLen.current === 0) {
      const sim = simulationRef.current;
      if (!sim) return;
      // Fit when the simulation settles — nodes are in final positions.
      // Fitting earlier (100ms) catches nodes mid-fling with extreme
      // transient positions, producing a degenerate zoom-out.
      const onEnd = () => {
        fitGraphInView();
      };
      sim.on('end', onEnd);
      // Safety net: if the simulation never emits 'end' (e.g. alphaTarget
      // keeps it alive), fit after a generous delay.
      const timer = window.setTimeout(fitGraphInView, 5000);
      return () => {
        sim.on('end', null);
        window.clearTimeout(timer);
      };
    }
    prevLen.current = nodes.length;
  }, [nodes.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Resize handling ---------------------------------------------------
  return (
    <div style={{ width: effectiveWidth, height: effectiveHeight, position: 'relative' }}>
      <svg ref={svgRef} width={effectiveWidth} height={effectiveHeight} style={{ display: 'block' }}>
        <g ref={zoomGroupRef} />
      </svg>
      <NodeContextMenu
        node={contextMenu?.node ?? null}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        items={contextMenu?.items ?? []}
        onClose={() => setContextMenu(null)}
      />
      <style>{`
        .node-label { pointer-events: none; }
        .link-hit { cursor: pointer; }
      `}</style>
    </div>
  );
});

/** Wrap text into lines no wider than `width` (approx via char count). */
function wrapText(text: string, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? current + ' ' + w : w;
    if (test.length * 6 > width && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function useWindowSize(): { width: number; height: number } {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

export default Graph;