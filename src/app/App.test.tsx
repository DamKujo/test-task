import { useQueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { HomePage } from '@/pages/home';
import { App } from './App';
import { AppProviders } from './providers';

describe('App', () => {
  it('renders the home page', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Скачать фото и видео товара WB' })).toBeInTheDocument();
  });

  it('provides a TanStack Query client', () => {
    // useQueryClient throws when no QueryClientProvider is above it.
    function QueryClientProbe() {
      useQueryClient();
      return <p>query client ready</p>;
    }

    render(
      <AppProviders>
        <HomePage />
        <QueryClientProbe />
      </AppProviders>,
    );

    expect(screen.getByText('query client ready')).toBeInTheDocument();
  });
});
