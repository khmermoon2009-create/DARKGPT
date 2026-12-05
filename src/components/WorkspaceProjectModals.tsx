import React, { useEffect, useState } from 'react';
import { AlertTriangle, FolderPlus, Layers, Pencil, X } from 'lucide-react';
import { api } from '../lib/api';
import type { ProjectGroup, Workspace } from '../types';

interface CreateWorkspaceModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (workspace: Workspace) => void;
}

/**
 * Modal for creating / adding a new Workspace ("Add My Workspace").
 */
export const CreateWorkspaceModal: React.FC<CreateWorkspaceModalProps> = ({
  open,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState('');
  const [plan, setPlan] = useState<Workspace['plan']>('Unlimited');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createWorkspace({ name, plan });
      setName('');
      onCreated(res.workspace);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create workspace');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Layers className="w-4 h-4 text-[#EF4444]" />
            <h2 className="font-[Outfit] text-base font-semibold text-white">
              Add New Workspace
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace modal"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Workspace Name
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Production Ops"
              className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Workspace Tier
            </label>
            <select
              value={plan}
              onChange={(e) => setPlan(e.target.value as Workspace['plan'])}
              className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-[#DC2626]"
            >
              <option value="Unlimited">Unlimited (No Limits · Never Expires)</option>
              <option value="Enterprise">Enterprise (Compliance + Dedicated Pools)</option>
              <option value="Team">Team (RBAC + Multi-Region)</option>
              <option value="Free">Free (Individual &amp; Prototyping)</option>
            </select>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-300 hover:bg-zinc-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="px-4 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Creating...' : 'Create Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface CreateProjectGroupModalProps {
  open: boolean;
  workspaceId: string;
  workspaceName: string;
  onClose: () => void;
  onCreated: (projectGroup: ProjectGroup) => void;
}

/**
 * Modal for creating a new Project ("Create new project") to group services into environments.
 */
export const CreateProjectGroupModal: React.FC<CreateProjectGroupModalProps> = ({
  open,
  workspaceId,
  workspaceName,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedEnvs, setSelectedEnvs] = useState<string[]>(['production', 'staging']);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const toggleEnv = (env: string) => {
    setSelectedEnvs((prev) =>
      prev.includes(env)
        ? prev.length > 1
          ? prev.filter((e) => e !== env)
          : prev
        : [...prev, env]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createProjectGroup({
        workspaceId,
        name,
        description,
        environments: selectedEnvs,
      });
      setName('');
      setDescription('');
      onCreated(res.projectGroup);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FolderPlus className="w-4 h-4 text-[#EF4444]" />
            <div>
              <h2 className="font-[Outfit] text-base font-semibold text-white">
                Create New Project
              </h2>
              <p className="text-[11px] text-zinc-400">
                Inside {workspaceName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create project modal"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-zinc-400">
            Projects allow you to group web services, static sites, and workers into shared deployment environments.
          </p>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Project Name
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Commerce Backend"
              className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Description (Optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="API gateway, background worker, and edge storefront"
              className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              Project Environments
            </label>
            <div className="flex flex-wrap gap-2">
              {['production', 'staging', 'preview'].map((env) => {
                const active = selectedEnvs.includes(env);
                return (
                  <button
                    key={env}
                    type="button"
                    onClick={() => toggleEnv(env)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono capitalize cursor-pointer ${
                      active
                        ? 'border-[#DC2626] bg-[#991B1B]/20 text-white'
                        : 'border-zinc-800 bg-[#09090B] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {env}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-300 hover:bg-zinc-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="px-4 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface RenameResourceModalProps {
  open: boolean;
  title: string;
  label: string;
  initialValue: string;
  placeholder?: string;
  helperText?: string;
  onClose: () => void;
  onConfirm: (newName: string) => Promise<void>;
}

/**
 * Reusable modal for renaming a Workspace, Project, or Web Service without window.prompt.
 */
export const RenameResourceModal: React.FC<RenameResourceModalProps> = ({
  open,
  title,
  label,
  initialValue,
  placeholder,
  helperText,
  onClose,
  onConfirm,
}) => {
  const [value, setValue] = useState(initialValue);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setError(null);
      setSubmitting(false);
    }
  }, [open, initialValue]);

  if (!open) return null;

  const trimmed = value.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (trimmed.length < 2) {
      setError('Name must be at least 2 characters.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onConfirm(trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rename failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Pencil className="w-4 h-4 text-[#EF4444]" />
            <h2 className="font-[Outfit] text-base font-semibold text-white">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rename modal"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {helperText && <p className="text-xs text-zinc-400">{helperText}</p>}
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">{label}</label>
            <input
              type="text"
              required
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={placeholder}
              className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-300 hover:bg-zinc-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || trimmed.length < 2}
              className="px-4 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Name'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ConfirmDeleteModalProps {
  open: boolean;
  title: string;
  itemName: string;
  description: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

/**
 * Destructive confirmation modal for deleting a Workspace, Project, or Web Service.
 */
export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  open,
  title,
  itemName,
  description,
  confirmLabel = 'Delete',
  onClose,
  onConfirm,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const handleConfirm = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#EF4444]" />
            <h2 className="font-[Outfit] text-base font-semibold text-white">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close delete confirmation"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="p-3 rounded-lg bg-[#09090B] border border-zinc-800 text-xs font-mono text-white">
            {itemName}
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">{description}</p>

          {error && (
            <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-300 hover:bg-zinc-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleConfirm()}
              className="px-4 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Deleting...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
