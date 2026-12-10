import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Home, Loader2, Pencil, Plus, RefreshCw, Trash2, Users, X } from 'lucide-react';
import type { HouseholdInfo, HouseholdMember } from '../lib/api';

interface HouseholdModalProps {
  open: boolean;
  onClose: () => void;
  households: HouseholdInfo[];
  members: HouseholdMember[];
  activeHouseholdId: string | null;
  onSwitchHousehold: (id: string) => Promise<void>;
  onCreateHousehold: (name: string) => Promise<void>;
  onJoinHousehold: (inviteCode: string) => Promise<void>;
  onRotateInvite: (id: string) => Promise<void>;
  onRenameHousehold?: (id: string, name: string) => Promise<void>;
  onUpdateMemberName?: (id: string, name: string) => Promise<void>;
  onDeleteHousehold?: (id: string) => Promise<void>;
}

export function HouseholdModal({
  open,
  onClose,
  households,
  members,
  activeHouseholdId,
  onSwitchHousehold,
  onCreateHousehold,
  onJoinHousehold,
  onRotateInvite,
  onRenameHousehold,
  onUpdateMemberName,
  onDeleteHousehold,
}: HouseholdModalProps) {
  const [newName, setNewName] = useState('');
  const [inviteInput, setInviteInput] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [editingMyName, setEditingMyName] = useState(false);
  const [myNameDraft, setMyNameDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<
    'switch' | 'create' | 'join' | 'rotate' | 'delete' | 'rename' | 'member-name' | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const busy = busyAction !== null;
  const active = households.find((h) => h.id === activeHouseholdId) ?? households[0];

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setError(null);
    setBusyAction('create');
    try {
      await onCreateHousehold(newName.trim());
      setNewName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create household');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    setError(null);
    setBusyAction('join');
    try {
      await onJoinHousehold(inviteInput.trim());
      setInviteInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid invite code');
    } finally {
      setBusyAction(null);
    }
  }

  async function copyCode(id: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1A17]/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Household & Sharing"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-[#FFFFFF] border border-[#E4DDD0] rounded-2xl shadow-[0_12px_36px_rgba(28,26,23,0.16)] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E4DDD0] bg-[#FAF7F2]">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#4D7C0F]" />
            <div>
              <h2 className="text-[16px] font-semibold text-[#1C1A17]">
                Shared Households
              </h2>
              <p className="text-[12px] text-[#6B6358]">
                Share your pantry, meal plan, and shop list with family
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close household modal"
            className="w-8 h-8 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {busyAction && (
            <div className="rounded-xl bg-[#ECFCCB] border border-[#BEF264] px-3.5 py-2.5 text-[13px] font-medium text-[#365314] flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>
                {busyAction === 'create'
                  ? 'Creating and seeding your new kitchen…'
                  : busyAction === 'switch'
                    ? 'Switching household and loading your kitchen…'
                    : busyAction === 'join'
                      ? 'Joining household…'
                      : busyAction === 'delete'
                        ? 'Deleting household…'
                        : 'Updating invite code…'}
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] px-3.5 py-2 text-[13px] text-[#991B1B]">
              {error}
            </div>
          )}

          {active && (
            <div className="rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4D7C0F]">
                    Active Household
                  </span>
                  {renaming ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!onRenameHousehold || !renameDraft.trim()) return;
                        setError(null);
                        setBusyAction('rename');
                        try {
                          await onRenameHousehold(active.id, renameDraft.trim());
                          setRenaming(false);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Failed to rename household');
                        } finally {
                          setBusyAction(null);
                        }
                      }}
                      className="mt-1 flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        minLength={2}
                        maxLength={80}
                        autoFocus
                        className="h-8 px-2.5 rounded-lg bg-[#FFFFFF] border border-[#D0C6B4] text-[13.5px] font-medium text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none flex-1 min-w-0"
                      />
                      <button
                        type="submit"
                        disabled={busy || renameDraft.trim().length < 2}
                        className="h-8 px-2.5 rounded-lg bg-[#4D7C0F] text-[#FAF7F2] text-[12px] font-medium disabled:opacity-50"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenaming(false)}
                        className="h-8 px-2 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[12px] text-[#575148]"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-[15px] font-semibold text-[#1C1A17] truncate">
                        {active.name}
                      </h3>
                      {active.role === 'owner' && onRenameHousehold && (
                        <button
                          type="button"
                          onClick={() => {
                            setRenameDraft(active.name);
                            setRenaming(true);
                          }}
                          aria-label="Rename household"
                          title="Rename household"
                          className="p-1 rounded-md text-[#575148] hover:text-[#1C1A17] hover:bg-[#FFFFFF]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <span className="text-[11.5px] px-2 py-0.5 rounded-full bg-[#ECFCCB] text-[#365314] font-medium capitalize shrink-0">
                  {active.role}
                </span>
              </div>

              {members.length > 0 && (
                <div className="pt-2 border-t border-[#E4DDD0] space-y-1.5">
                  <div className="text-[11.5px] font-semibold text-[#575148]">
                    Members ({members.length})
                  </div>
                  <div className="space-y-1">
                    {members.map((m) => (
                      <div
                        key={m.user_id}
                        className="flex items-center justify-between gap-2 text-[12.5px] px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0]"
                      >
                        <div className="min-w-0 flex-1">
                          {m.is_current_user && editingMyName ? (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (!onUpdateMemberName || !myNameDraft.trim()) return;
                                setBusyAction('member-name');
                                try {
                                  await onUpdateMemberName(active.id, myNameDraft.trim());
                                  setEditingMyName(false);
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : 'Failed to update name');
                                } finally {
                                  setBusyAction(null);
                                }
                              }}
                              className="flex items-center gap-1.5"
                            >
                              <input
                                type="text"
                                value={myNameDraft}
                                onChange={(e) => setMyNameDraft(e.target.value)}
                                maxLength={60}
                                autoFocus
                                className="h-7 px-2 rounded border border-[#D0C6B4] bg-[#FAF7F2] text-[12px] text-[#1C1A17] flex-1 min-w-0"
                              />
                              <button
                                type="submit"
                                disabled={busy || !myNameDraft.trim()}
                                className="h-7 px-2 rounded bg-[#4D7C0F] text-[#FAF7F2] text-[11px] font-medium"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingMyName(false)}
                                className="h-7 px-2 rounded border border-[#E4DDD0] text-[11px] text-[#575148]"
                              >
                                Cancel
                              </button>
                            </form>
                          ) : (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-medium text-[#1C1A17] truncate">
                                {m.name}
                              </span>
                              {m.is_current_user && (
                                <span className="text-[10.5px] text-[#4D7C0F] font-medium">(You)</span>
                              )}
                              {m.is_current_user && onUpdateMemberName && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMyNameDraft(m.name);
                                    setEditingMyName(true);
                                  }}
                                  aria-label="Edit your display name"
                                  title="Edit your display name"
                                  className="p-0.5 text-[#575148] hover:text-[#1C1A17]"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                          {m.email && (
                            <div className="text-[11px] text-[#6B6358] truncate">{m.email}</div>
                          )}
                        </div>
                        <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0] text-[#575148] capitalize shrink-0">
                          {m.role}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1 min-w-[160px] flex items-center justify-between px-3 py-2 rounded-lg bg-[#FFFFFF] border border-[#D0C6B4]">
                  <span className="text-[12px] text-[#6B6358]">Invite Code</span>
                  <span className="font-mono-data text-[13.5px] font-semibold text-[#1C1A17] tracking-wider">
                    {active.invite_code}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void copyCode(active.id, active.invite_code)}
                  className="h-9 px-3 rounded-lg border border-[#D0C6B4] bg-[#FFFFFF] hover:bg-[#F3EFE6] text-[12.5px] font-medium text-[#1C1A17] inline-flex items-center gap-1.5"
                >
                  {copiedId === active.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#4D7C0F]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#575148]" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                {active.role === 'owner' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onRotateInvite(active.id)}
                    title="Generate a new invite code (invalidates old one)"
                    className="h-9 px-3 rounded-lg border border-[#D0C6B4] bg-[#FFFFFF] hover:bg-[#F3EFE6] text-[12.5px] font-medium text-[#575148] inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Rotate</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {households.length > 1 && (
            <div className="space-y-2">
              <h4 className="text-[12.5px] font-semibold text-[#575148]">
                Switch Household
              </h4>
              <div className="space-y-1.5">
                {households.map((h) => {
                  const isCurrent = h.id === active?.id;
                  return (
                    <div key={h.id} className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy || isCurrent}
                        onClick={async () => {
                          setError(null);
                          setBusyAction('switch');
                          try {
                            await onSwitchHousehold(h.id);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed to switch household');
                          } finally {
                            setBusyAction(null);
                          }
                        }}
                        className={`flex-1 flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left transition-colors ${
                          isCurrent
                            ? 'bg-[#ECFCCB] border-[#A3E635] text-[#365314]'
                            : 'bg-[#FFFFFF] border-[#E4DDD0] hover:border-[#D0C6B4] text-[#1C1A17]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Home className="w-4 h-4 shrink-0" />
                          <span className="text-[13.5px] font-medium truncate">{h.name}</span>
                        </div>
                        <span className="text-[11.5px] capitalize opacity-80 shrink-0">
                          {isCurrent ? 'Active' : h.role}
                        </span>
                      </button>
                      {onDeleteHousehold && !isCurrent && h.role === 'owner' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setError(null);
                            setBusyAction('delete');
                            try {
                              await onDeleteHousehold(h.id);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Failed to delete household');
                            } finally {
                              setBusyAction(null);
                            }
                          }}
                          aria-label={`Delete ${h.name}`}
                          title="Delete duplicate household"
                          className="w-10 h-10 rounded-xl border border-[#E4DDD0] bg-[#FFFFFF] hover:border-[#FCA5A5] text-[#6B6358] hover:text-[#B91C1C] flex items-center justify-center shrink-0 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <form onSubmit={handleJoin} className="space-y-2 pt-2 border-t border-[#E4DDD0]">
            <label className="block text-[12.5px] font-semibold text-[#575148]">
              Join a Household with Invite Code
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                placeholder="e.g. A1B2C3D4"
                className="flex-1 h-9 px-3 rounded-xl border border-[#D0C6B4] bg-[#FFFFFF] font-mono-data text-[13px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !inviteInput.trim()}
                className="h-9 px-4 rounded-xl bg-[#4D7C0F] hover:bg-[#3F660C] text-[#FFFFFF] text-[13px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {busyAction === 'join' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{busyAction === 'join' ? 'Joining…' : 'Join'}</span>
              </button>
            </div>
          </form>

          <form onSubmit={handleCreate} className="space-y-2 pt-2 border-t border-[#E4DDD0]">
            <label className="block text-[12.5px] font-semibold text-[#575148]">
              Create a New Household
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Weekend Home Kitchen"
                className="flex-1 h-9 px-3 rounded-xl border border-[#D0C6B4] bg-[#FFFFFF] text-[13px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !newName.trim()}
                className="h-9 px-4 rounded-xl bg-[#1C1A17] hover:bg-[#33302A] text-[#FFFFFF] text-[13px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {busyAction === 'create' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>{busyAction === 'create' ? 'Creating…' : 'Create'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
