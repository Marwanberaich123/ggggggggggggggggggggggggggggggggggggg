export interface TikTokProfile {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  followers: number | null;
  verified: boolean;
  source: 'live' | 'demo';
}

export interface CoinTransaction {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  amount: number;
  createdAt: string;
  source: 'live' | 'demo';
}
