interface FilterAsset {
  id: number;
  name: string;
  parentId: number | null;
  orderNum: number;
  schoolName: string;
}

interface FilterTerminal {
  assetName: string;
  schoolName: string;
}

export interface AssetFilterNode {
  key: string;
  name: string;
  count: number;
  assetNames: string[];
  children: AssetFilterNode[];
}

export function buildAssetFilterTree(
  assets: FilterAsset[],
  terminals: FilterTerminal[],
  schoolName?: string
): AssetFilterNode[] {
  const scopedAssets = assets
    .filter((asset) => !schoolName || asset.schoolName === schoolName)
    .slice()
    .sort((a, b) => a.orderNum - b.orderNum);
  const counts = new Map<string, number>();
  terminals.forEach((terminal) => {
    if (schoolName && terminal.schoolName !== schoolName) return;
    const name = terminal.assetName || '未关联资产';
    counts.set(name, (counts.get(name) || 0) + 1);
  });

  const nodes = new Map<number, AssetFilterNode>();
  const roots: AssetFilterNode[] = [];
  scopedAssets.forEach((asset) => {
    nodes.set(asset.id, {
      key: `asset-${asset.id}`,
      name: asset.name,
      count: 0,
      assetNames: [asset.name],
      children: [],
    });
  });
  scopedAssets.forEach((asset) => {
    const node = nodes.get(asset.id)!;
    const parent = asset.parentId === null ? undefined : nodes.get(asset.parentId);
    if (parent) parent.children.push(node);
    else roots.push(node);
  });

  // 保留未关联终端及资产台账以外的历史资产名称。
  const knownNames = new Set(scopedAssets.map((asset) => asset.name));
  counts.forEach((count, name) => {
    if (knownNames.has(name)) return;
    roots.push({ key: `terminal-asset-${name}`, name, count, assetNames: [name], children: [] });
  });

  const summarize = (node: AssetFilterNode) => {
    node.children.forEach(summarize);
    node.assetNames = [...new Set([node.name, ...node.children.flatMap((child) => child.assetNames)])];
    node.count = node.assetNames.reduce((total, name) => total + (counts.get(name) || 0), 0);
  };
  roots.forEach(summarize);
  return roots;
}

export function searchAssetFilterTree(nodes: AssetFilterNode[], keyword: string): AssetFilterNode[] {
  const query = keyword.trim().toLowerCase();
  if (!query) return nodes;
  return nodes.flatMap((node) => {
    if (node.name.toLowerCase().includes(query)) return [node];
    const children = searchAssetFilterTree(node.children, query);
    return children.length > 0 ? [{ ...node, children }] : [];
  });
}
