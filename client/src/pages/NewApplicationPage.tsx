import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Send } from 'lucide-react';
import { api, ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { ApplicantDetails } from '../types/spec';

export const NewApplicationPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [details, setDetails] = useState<ApplicantDetails>({
    fullName: user?.name ?? '',
    email: user?.email ?? '',
    phone: user?.phone ?? '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    postalCode: '',
    planName: 'Full Fibre 500 Mbps',
  });
  const [error, setError] = useState<{ code?: string; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { application } = await api.createApplication(details);
      navigate(`/applications/${application.id}`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ code: err.code, message: err.message });
      } else {
        setError({ message: 'Unable to submit application.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <h1 className="text-2xl font-bold text-slate-900">New Broadband Application</h1>
      <p className="mt-1 text-sm text-slate-600">
        Uses synthetic applicant details only. Your application starts on the currently published
        onboarding workflow.
      </p>

      {error?.code === 'NO_PUBLISHED_WORKFLOW' ? (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950"
        >
          <div className="flex items-center gap-2 font-bold">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
            Applications temporarily unavailable
          </div>
          <p className="mt-1 text-sm">
            No published onboarding workflow exists yet. An admin must review and publish an
            onboarding workflow before new applications can be accepted.
          </p>
        </div>
      ) : (
        error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
          >
            {error.message}
          </div>
        )
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="app-fullName" className="mb-1 block text-sm font-semibold text-slate-800">
              Full name
            </label>
            <input
              id="app-fullName"
              name="fullName"
              required
              autoComplete="name"
              value={details.fullName}
              onChange={(e) => setDetails({ ...details, fullName: e.target.value })}
              className="min-h-12 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="app-email" className="mb-1 block text-sm font-semibold text-slate-800">
              Email
            </label>
            <input
              id="app-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              value={details.email}
              onChange={(e) => setDetails({ ...details, email: e.target.value })}
              className="min-h-12 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="app-phone" className="mb-1 block text-sm font-semibold text-slate-800">
              Phone
            </label>
            <input
              id="app-phone"
              name="phone"
              type="tel"
              required
              autoComplete="tel"
              value={details.phone}
              onChange={(e) => setDetails({ ...details, phone: e.target.value })}
              className="min-h-12 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="app-plan" className="mb-1 block text-sm font-semibold text-slate-800">
              Broadband plan
            </label>
            <select
              id="app-plan"
              name="planName"
              value={details.planName}
              onChange={(e) => setDetails({ ...details, planName: e.target.value })}
              className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="Full Fibre 500 Mbps">Full Fibre 500 Mbps</option>
              <option value="Fibre 150 Essential">Fibre 150 Essential</option>
              <option value="Gigafast 900 Mbps">Gigafast 900 Mbps</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="app-addr1" className="mb-1 block text-sm font-semibold text-slate-800">
            Address line 1
          </label>
          <input
            id="app-addr1"
            name="addressLine1"
            required
            autoComplete="address-line1"
            value={details.addressLine1}
            onChange={(e) => setDetails({ ...details, addressLine1: e.target.value })}
            className="min-h-12 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="app-addr2" className="mb-1 block text-sm font-semibold text-slate-800">
              Address line 2
            </label>
            <input
              id="app-addr2"
              name="addressLine2"
              autoComplete="address-line2"
              value={details.addressLine2}
              onChange={(e) => setDetails({ ...details, addressLine2: e.target.value })}
              className="min-h-12 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="app-city" className="mb-1 block text-sm font-semibold text-slate-800">
              City
            </label>
            <input
              id="app-city"
              name="city"
              required
              autoComplete="address-level2"
              value={details.city}
              onChange={(e) => setDetails({ ...details, city: e.target.value })}
              className="min-h-12 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="app-postal" className="mb-1 block text-sm font-semibold text-slate-800">
              Postal code
            </label>
            <input
              id="app-postal"
              name="postalCode"
              autoComplete="postal-code"
              value={details.postalCode}
              onChange={(e) => setDetails({ ...details, postalCode: e.target.value })}
              className="min-h-12 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-cyan-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-cyan-950 disabled:opacity-60"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {submitting ? 'Submitting…' : 'Submit Application'}
        </button>
      </form>
    </div>
  );
};
