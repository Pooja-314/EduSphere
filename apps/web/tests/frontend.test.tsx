import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import LandingPage from '../src/app/page';
import VerifyCertificatePage from '../src/app/verify/page';

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) =>
    React.createElement('a', { href, ...props }, children),
}));

describe('EduSphere Frontend UI Tests', () => {
  it('renders the EduSphere enterprise landing page with primary CTAs and capabilities', () => {
    render(<LandingPage />);
    expect(screen.getByText(/Enterprise Learning/i)).toBeInTheDocument();
    expect(screen.getByText(/Explore Course Catalog/i)).toBeInTheDocument();
    expect(screen.getByText(/Grounded AI & Learning Plan Agent/i)).toBeInTheDocument();
    expect(screen.getByText(/Verifiable Certificates/i)).toBeInTheDocument();
  });

  it('renders the certificate verification interface and allows input changes', () => {
    render(<VerifyCertificatePage />);
    const input = screen.getByLabelText(/Certificate Verification Code/i) as HTMLInputElement;
    expect(input.value).toBe('EDUSPHERE-CERT-2026-FS001');
    fireEvent.change(input, { target: { value: 'EDUSPHERE-CERT-2026-TEST' } });
    expect(input.value).toBe('EDUSPHERE-CERT-2026-TEST');
    expect(screen.getByRole('button', { name: /Verify/i })).toBeInTheDocument();
  });
});
