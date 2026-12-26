import { Check, Copy, Link2, PlugZap, Users } from 'lucide-react';
import { motion } from 'framer-motion';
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
    <div className="grid h-full grid-cols-1 gap-5 lg:grid-cols-2 overflow-y-auto pr-1">
      {/* MCP Integration Card */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="neu-surface rounded-3xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <div className="neu-cta-purple flex h-9 w-9 items-center justify-center rounded-xl">
            <PlugZap className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-[#F8F5FC]">Remote MCP Server (Streamable HTTP)</h3>
            <p className="text-xs text-[#B6B0BF]">Connect Claude Desktop, Cursor, or MCP Inspector with your bearer token</p>
          </div>
        </div>

        <div>
          <label className="text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">MCP Endpoint</label>
          <div className="mt-1 flex items-center gap-2">
            <code className="visme-input flex-1 rounded-xl px-3 py-2 font-mono text-xs text-[#F3BF4C]">
              {mcpUrl}
            </code>
            <button
              onClick={() => copyText('url', mcpUrl)}
              className="neu-button inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-[#F4F1F8]"
            >
              {copied === 'url' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              Copy
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">
              Client JSON Config
            </label>
            <button
              onClick={() => copyText('config', mcpClientConfig)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#F3BF4C] hover:underline"
            >
              {copied === 'config' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === 'config' ? 'Copied!' : 'Copy Config'}
            </button>
          </div>
          <pre className="neu-inset mt-1.5 overflow-x-auto rounded-2xl p-3.5 font-mono text-[11px] text-emerald-300">
            {mcpClientConfig}
          </pre>
        </div>

        <div className="neu-inset rounded-xl p-3 text-xs text-[#D6D0DF]">
          <strong className="text-[#F3BF4C]">Exposed MCP Tools (8):</strong>{' '}
          <span className="font-mono text-[11px]">
            search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order
          </span>
        </div>
      </motion.section>

      {/* Group Order Card (Bonus) */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="neu-surface rounded-3xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <div className="neu-button flex h-9 w-9 items-center justify-center rounded-xl text-emerald-400">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-[#F8F5FC]">Group Order Share Link (Bonus)</h3>
            <p className="text-xs text-[#B6B0BF]">Let friends add items from a shared link, then checkout safely</p>
          </div>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={groupTitle}
            onChange={(e) => setGroupTitle(e.target.value)}
            placeholder="Group order title..."
            className="visme-input flex-1 rounded-xl px-3 py-2 text-xs"
          />
          <button
            onClick={handleCreateGroup}
            className="neu-cta-purple rounded-xl px-4 py-2 text-xs font-semibold hover:brightness-110 transition"
          >
            Create Link
          </button>
        </div>

        {activeGroup && (
          <div className="neu-inset space-y-3 rounded-2xl p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#F8F5FC]">{activeGroup.title}</span>
              <button
                onClick={handleRefreshGroup}
                className="text-xs font-semibold text-[#F3BF4C] hover:underline"
              >
                Refresh items
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                readOnly
                value={shareUrl}
                className="visme-input flex-1 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-[#F3BF4C]"
              />
              <button
                onClick={() => copyText('group', shareUrl)}
                className="neu-button inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#F4F1F8]"
              >
                <Link2 className="h-3.5 w-3.5" /> {copied === 'group' ? 'Copied' : 'Copy'}
              </button>
              <a
                href={shareUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-[#F3BF4C]/20 px-2.5 py-1.5 text-xs font-semibold text-[#F3BF4C] hover:bg-[#F3BF4C]/30"
              >
                Open
              </a>
            </div>

            <div className="space-y-1.5">
              {activeGroup.items.length === 0 ? (
                <p className="text-xs text-[#9B93A6]">No friend items added yet — share the link above!</p>
              ) : (
                activeGroup.items.map((item, idx) => (
                  <div key={idx} className="neu-button flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs text-[#F4F1F8]">
                    <span>
                      <strong>{item.member_name}</strong>: {item.quantity}× {item.dish_name}
                    </span>
                    <span className="font-mono font-semibold text-emerald-300">₹{item.price * item.quantity}</span>
                  </div>
                ))
              )}
            </div>

            {activeGroup.items.length > 0 && (
              <div className="flex items-center justify-between border-t border-white/10 pt-2">
                <span className="font-mono text-xs font-bold text-[#F3BF4C]">Group Total: ₹{activeGroup.total}</span>
                <button
                  onClick={handleImportGroup}
                  disabled={importing || activeGroup.status === 'ORDERED'}
                  className="neu-cta-purple rounded-xl px-3.5 py-1.5 text-xs font-semibold hover:brightness-110 disabled:opacity-50"
                >
                  {activeGroup.status === 'ORDERED' ? 'Imported' : importing ? 'Importing...' : 'Import Safe Items to My Cart'}
                </button>
              </div>
            )}

            {importMsg && (
              <p className="rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs font-medium text-emerald-300">
                {importMsg}
              </p>
            )}
          </div>
        )}
      </motion.section>
    </div>
  );
}
