'use client';
import { useActionState } from 'react';
import { createOrgAction } from './actions';
import type { ActionState } from './_state';

export function CreateOrgForm() {
  const [state, action, pending] = useActionState<ActionState, FormData>(createOrgAction, {});

  return (
    <form action={action} className="card space-y-4 p-5">
      <div>
        <label className="label" htmlFor="name">
          Organization name
        </label>
        <input id="name" name="name" className="input" placeholder="Acme Inc" required />
      </div>
      <div>
        <label className="label" htmlFor="slug">
          Handle
        </label>
        <div className="flex items-center gap-2">
          <span className="text-muted">@</span>
          <input id="slug" name="slug" className="input" placeholder="acme" required />
        </div>
        <p className="mt-1 text-xs text-muted">
          Systems are referenced as <span className="mono">@handle/system</span>. Lowercase, hyphens
          allowed.
        </p>
      </div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? 'Creating…' : 'Create organization'}
      </button>
    </form>
  );
}
