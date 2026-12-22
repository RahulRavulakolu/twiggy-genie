import { Check, Copy, Link2, PlugZap, Users } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import type { GroupOrder, UserProfile } from '../types';

export function McpAndGroupTab(props: {
  token: string;
  user: UserProfile;
  onGroupImported: () => void;
}) {
  const { token, user, onGroupImported } = props;
  const [copied, setCopied] = useState<'url' | 'config' | 'group' | null>(null);
  const [groupTitle, setGroupTitle] = useState(`${user.name}'s Team Order`);
  const [activeGroup, setActiveGroup] = useState<GroupOrder | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const mcpUrl = `${origin}/mcp`;

  const mcpClientConfig = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const copyText = (kind: 'url' | 'config' | 'group', val: string) => {
    navigator.clipboard?.writeText(val);
    setCopied(kind);
    setTimeout(() => setCopied(null), 1800);
  };

  const handleCreateGroup = async () => {
    const res = await api.createGroup(token, groupTitle);
    setActiveGroup(res.group);
    setImportMsg(null);
  };

  const handleRefreshGroup = async () => {
    if (!activeGroup) return;
    const res = await api.getGroup(activeGroup.id);
    setActiveGroup(res.group);
  };

  const handleImportGroup = async () => {
    if (!activeGroup || importing) return;
    setImporting(true);
    try {
      const res = await api.importGroup(token, activeGroup.id);
      setImportMsg(
        `Imported ${res.imported} item(s) to your cart.${res.skipped.length ? ` Skipped ${res.skipped.length} unsafe item(s) by guardrails.` : ''}`
      );
      await handleRefreshGroup();
      onGroupImported();
    } catch (err) {
      setImportMsg(err instanceof Error ? err.message : 'Failed to import group items');
    } finally {
      setImporting(false);
    }
  };

  const shareUrl = activeGroup ? `${origin}/?group=${activeGroup.id}` : '';

  return (
    <div className="grid h-full grid-cols-1 gap-4 lg:grid-cols-2 overflow-y-auto pr-1">
      {/* MCP Integration Card */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
            <PlugZap className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-stone-900">Remote MCP Server (Streamable HTTP)</h3>
            <p className="text-xs text-stone-500">Connect Claude Desktop, Cursor, or MCP Inspector with your bearer token</p>
          </div>
        </div>

        <div>
          <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">MCP Endpoint</label>
          <div className="mt-1 flex items-center gap-2">
            <code className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-xs text-stone-800">
              {mcpUrl}
            </code>
            <button
              onClick={() => copyText('url', mcpUrl)}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold hover:bg-stone-50"
            >
              {copied === 'url' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              Copy
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              Client JSON Config
            </label>
            <button
              onClick={() => copyText('config', mcpClientConfig)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline"
            >
              {copied === 'config' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === 'config' ? 'Copied!' : 'Copy Config'}
            </button>
          </div>
          <pre className="mt-1.5 overflow-x-auto rounded-xl border border-stone-200 bg-stone-900 p-3 font-mono text-[11px] text-stone-100">
            {mcpClientConfig}
          </pre>
        </div>

        <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600">
          <strong>Exposed MCP Tools (8):</strong>{' '}
          <span className="font-mono text-[11px]">
            search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order
          </span>
        </div>
      </section>

      {/* Group Order Card (Bonus) */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-stone-900">Group Order Share Link (Bonus)</h3>
            <p className="text-xs text-stone-500">Let friends add items from a shared link, then checkout safely</p>
          </div>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={groupTitle}
            onChange={(e) => setGroupTitle(e.target.value)}
            placeholder="Group order title..."
            className="flex-1 rounded-xl border border-stone-200 px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
          />
          <button
            onClick={handleCreateGroup}
            className="rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600 transition"
          >
            Create Link
          </button>
        </div>

        {activeGroup && (
          <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-stone-900">{activeGroup.title}</span>
              <button
                onClick={handleRefreshGroup}
                className="text-xs font-semibold text-orange-600 hover:underline"
              >
                Refresh items
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                readOnly
                value={shareUrl}
                className="flex-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-stone-700"
              />
              <button
                onClick={() => copyText('group', shareUrl)}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold hover:bg-stone-100"
              >
                <Link2 className="h-3.5 w-3.5" /> {copied === 'group' ? 'Copied' : 'Copy'}
              </button>
              <a
                href={shareUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-orange-100 px-2.5 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-200"
              >
                Open
              </a>
            </div>

            <div className="space-y-1.5">
              {activeGroup.items.length === 0 ? (
                <p className="text-xs text-stone-400">No friend items added yet — share the link above!</p>
              ) : (
                activeGroup.items.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-xs">
                    <span>
                      <strong>{item.member_name}</strong>: {item.quantity}× {item.dish_name}
                    </span>
                    <span className="font-mono font-semibold">₹{item.price * item.quantity}</span>
                  </div>
                ))
              )}
            </div>

            {activeGroup.items.length > 0 && (
              <div className="flex items-center justify-between border-t border-stone-200 pt-2">
                <span className="font-mono text-xs font-bold">Group Total: ₹{activeGroup.total}</span>
                <button
                  onClick={handleImportGroup}
                  disabled={importing || activeGroup.status === 'ORDERED'}
                  className="rounded-xl bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                >
                  {activeGroup.status === 'ORDERED' ? 'Imported' : importing ? 'Importing...' : 'Import Safe Items to My Cart'}
                </button>
              </div>
            )}

            {importMsg && (
              <p className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700">
                {importMsg}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
