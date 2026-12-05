import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';

describe('MediLens AI+ UI & Language Switching', () => {
  it('renders landing page hero headline and switches to Urdu RTL', async () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { name: /Understand Your Health\. In Your Language\./i }),
    ).toBeInTheDocument();

    const selectors = screen.getAllByLabelText('Select preferred language');
    fireEvent.change(selectors[0], { target: { value: 'ur' } });

    expect(document.documentElement.lang).toBe('ur');
    expect(document.documentElement.dir).toBe('rtl');
    expect(
      screen.getByRole('heading', { name: /اپنی صحت کو سمجھیں۔ اپنی زبان میں۔/ }),
    ).toBeInTheDocument();

    fireEvent.change(selectors[0], { target: { value: 'mr' } });
    expect(document.documentElement.lang).toBe('mr');
    expect(document.documentElement.dir).toBe('ltr');
  });
});
