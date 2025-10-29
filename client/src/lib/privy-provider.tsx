import { PrivyProvider } from '@privy-io/react-auth';
import { base } from 'viem/chains';

export function AppPrivyProvider({ children }: { children: React.ReactNode }) {
  const handleLogin = async (user: any) => {
    try {
      const address = user?.wallet?.address;
      if (address) {
        // Trigger daily login to award welcome bonus
        const response = await fetch('/api/login-streak/check-in', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ address }),
          credentials: 'include',
        });

        if (response.ok) {
          const data = await response.json();
          if (data.isFirstLogin) {
            console.log('✅ Welcome bonus awarded!', data);
          } else if (data.pointsEarned > 0) {
            console.log('✅ Daily login bonus!', data);
          }
        }
      }
    } catch (error) {
      console.error('Failed to trigger daily login:', error);
    }
  };

  return (
    <PrivyProvider
      appId={import.meta.env.VITE_PRIVY_APP_ID || ''}
      config={{
        loginMethods: ['wallet', 'email', 'google'],
        appearance: {
          theme: 'dark',
          accentColor: '#22c55e',
          logo: '/logo.svg',
        },
        defaultChain: base,
        supportedChains: [base],
        embeddedWallets: {
          createOnLogin: 'users-without-wallets',
        },
      }}
      onLogin={handleLogin}
    >
      {children}
    </PrivyProvider>
  );
}