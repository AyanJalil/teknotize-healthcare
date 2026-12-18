import { ReactNode } from 'react';
import Logo from '../../components/Logo';

const STAFF_ASIDE = {
  heading: "One record for every patient, from the front desk to discharge.",
  text: "Registration, appointments, clinical notes, admissions, laboratory, pharmacy and billing — connected in one hospital management system.",
};

export const PATIENT_ASIDE = {
  heading: "Your health record, on your phone.",
  text: "Book appointments with our doctors, and see your prescriptions, lab reports, visit summaries and bills — any time.",
};

const AuthShell = ({
  title,
  subtitle,
  children,
  aside = STAFF_ASIDE,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  aside?: { heading: string; text: string };
}) => (
  <div className="flex min-h-screen bg-whiten">
    <div className="hidden w-[44%] flex-col justify-between bg-primary-800 p-12 text-white lg:flex">
      <span className="flex items-center gap-2.5">
        <svg viewBox="0 0 32 32" className="h-9 w-9" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#fff" />
          <path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#0F766E" />
        </svg>
        <span className="text-lg font-semibold">Teknotize Healthcare</span>
      </span>
      <div>
        <h2 className="text-3xl font-semibold leading-tight">{aside.heading}</h2>
        <p className="mt-4 max-w-md text-primary-100">
          {aside.text}
        </p>
      </div>
      <p className="text-xs text-primary-200">© {new Date().getFullYear()} Teknotize Healthcare</p>
    </div>
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="mb-8 lg:hidden">
          <Logo />
        </div>
        <h1 className="text-2xl font-semibold text-black">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-body">{subtitle}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </div>
  </div>
);

export default AuthShell;
