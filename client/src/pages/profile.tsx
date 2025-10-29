
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { usePrivy } from "@privy-io/react-auth";
import { useLocation } from "wouter";
import type { Coin } from "@shared/schema";
import { CoinCard } from "@/components/coin-card";
import {
  User as UserIcon,
  Share2,
  Copy,
  Check,
  Edit2,
  Settings,
  Bell,
  Grid3x3,
  Heart,
  Bookmark,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { getCoin } from "@zoralabs/coins-sdk";
import { base } from "viem/chains";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { createAvatar } from '@dicebear/core';
import { avataaars } from '@dicebear/collection';
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatSmartCurrency } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

export default function Profile() {
  const { user: privyUser, authenticated } = usePrivy();
  const [selectedTab, setSelectedTab] = useState<"coins" | "liked" | "saved">("coins");
  const [copied, setCopied] = useState(false);
  const [totalEarnings, setTotalEarnings] = useState<number>(0);
  const [totalMarketCap, setTotalMarketCap] = useState<number>(0);
  const [totalHolders, setTotalHolders] = useState<number>(0);
  const [isLoadingStats, setIsLoadingStats] = useState(false);
  const [followersCount, setFollowersCount] = useState<number>(0);
  const [followingCount, setFollowingCount] = useState<number>(0);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [profileImage, setProfileImage] = useState<File | null>(null);
  const [profileImageUrl, setProfileImageUrl] = useState<string>("");
  const [walletAddress, setWalletAddress] = useState<string>("");
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [shareUrl, setShareUrl] = useState<string>("");

  const address = privyUser?.wallet?.address;

  const avatarSvg = createAvatar(avataaars, {
    seed: address || 'anonymous',
    size: 128,
  }).toDataUri();

  const { data: creatorData, isLoading: isLoadingCreatorData } = useQuery({
    queryKey: ['/api/creators/address', address],
    enabled: !!address && authenticated,
  });

  const { data: followers = [] } = useQuery({
    queryKey: ['/api/follows/followers', address],
    enabled: !!address && authenticated,
  });

  const { data: following = [] } = useQuery({
    queryKey: ['/api/follows/following', address],
    enabled: !!address && authenticated,
  });

  useEffect(() => {
    setFollowersCount(followers.length || 0);
    setFollowingCount(following.length || 0);
  }, [followers, following]);

  const { data: coins = [], isLoading: isLoadingCoins } = useQuery<Coin[]>({
    queryKey: ["/api/coins"],
  });

  const createdCoins = useMemo(() => {
    if (!address) return [];
    return coins.filter(coin =>
      coin.creatorWallet && coin.creatorWallet.toLowerCase() === address.toLowerCase()
    );
  }, [coins, address]);

  const displayedCoins = createdCoins.filter(coin => coin.address !== null) as Array<typeof createdCoins[0] & { address: string }>;

  useEffect(() => {
    if (!address || !authenticated || !createdCoins.length) {
      setTotalEarnings(0);
      setTotalMarketCap(0);
      setTotalHolders(0);
      setIsLoadingStats(false);
      return;
    }

    let isMounted = true;
    setIsLoadingStats(true);

    async function fetchAllStats() {
      try {
        let earnings = 0;
        let marketCap = 0;
        let holders = 0;

        for (const coin of createdCoins) {
          if (coin.address && coin.status === 'active') {
            try {
              const coinData = await getCoin({
                address: coin.address as `0x${string}`,
                chain: base,
              });

              const tokenData = coinData.data?.zora20Token;

              if (tokenData?.creatorEarnings && tokenData.creatorEarnings.length > 0) {
                const earningAmount = parseFloat(String(tokenData.creatorEarnings[0].amountUsd || tokenData.creatorEarnings[0].amount?.amountDecimal || "0"));
                earnings += earningAmount;
              }

              if (tokenData?.marketCap) {
                marketCap += parseFloat(tokenData.marketCap);
              }

              if (tokenData?.uniqueHolders) {
                holders += tokenData.uniqueHolders;
              }
            } catch (err) {
              console.error(`Error fetching coin stats for ${coin.address}:`, err);
            }
          }
        }

        if (isMounted) {
          setTotalEarnings(earnings);
          setTotalMarketCap(marketCap);
          setTotalHolders(holders);
          setIsLoadingStats(false);
        }
      } catch (error) {
        console.error("Error fetching creator stats:", error);
        if (isMounted) {
          setTotalEarnings(0);
          setTotalMarketCap(0);
          setTotalHolders(0);
          setIsLoadingStats(false);
        }
      }
    }

    fetchAllStats();

    return () => {
      isMounted = false;
    };
  }, [address, authenticated, createdCoins]);

  const formatAddress = (addr: string) => {
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
  };

  const handleCopyAddress = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      toast({
        title: "Address copied",
        description: "Wallet address copied to clipboard",
      });
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      toast({
        title: "Failed to copy",
        description: "Could not copy address to clipboard",
        variant: "destructive",
      });
    }
  };

  const handleShare = async () => {
    if (!address) return;
    const url = shareUrl || `${window.location.origin}/profile/${address}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${creatorData?.name || formatAddress(address)} - CoinIT Profile`,
          text: `Check out my profile on CoinIT!`,
          url: url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        toast({
          title: "Link copied",
          description: "Profile link copied to clipboard",
        });
      }
    } catch (error) {
      console.error('Error sharing:', error);
    }
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setProfileImage(file);

      setIsUploadingImage(true);
      try {
        const formData = new FormData();
        formData.append('file', file);

        const response = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          throw new Error('Failed to upload image');
        }

        const data = await response.json();
        setProfileImageUrl(data.url);

        toast({
          title: "Image uploaded",
          description: "Profile image uploaded successfully",
        });
      } catch (error) {
        console.error('Image upload error:', error);
        toast({
          title: "Upload failed",
          description: "Failed to upload profile image",
          variant: "destructive",
        });
      } finally {
        setIsUploadingImage(false);
      }
    }
  };

  useEffect(() => {
    if (creatorData) {
      setUsername(creatorData.name || '');
      setBio(creatorData.bio || '');
      setProfileImageUrl(creatorData.avatar || '');
      setWalletAddress(creatorData.walletAddress || address || '');
    }
  }, [creatorData, address]);

  useEffect(() => {
    if (address) {
      const profilePath = creatorData?.name
        ? `/@${creatorData.name}`
        : `/profile/${address}`;
      const profileUrl = `${window.location.origin}${profilePath}`;
      setShareUrl(profileUrl);
    }
  }, [address, creatorData]);

  const handleSaveProfile = async () => {
    if (!address) {
      toast({
        title: "Error",
        description: "No wallet address found",
        variant: "destructive",
      });
      return;
    }

    // Validate wallet address format if provided
    if (walletAddress && !walletAddress.match(/^0x[a-fA-F0-9]{40}$/)) {
      toast({
        title: "Error",
        description: "Invalid wallet address format. Must be a valid Ethereum address (0x...)",
        variant: "destructive",
      });
      return;
    }

    setIsSavingProfile(true);
    try {
      let creator: any = creatorData;

      if (!creator) {
        const createResponse = await apiRequest('POST', '/api/creators', {
          address,
          name: username.trim() || null,
          bio: bio.trim() || null,
          avatar: profileImageUrl || null,
          walletAddress: walletAddress.trim() || null,
        });
        
        if (!createResponse.ok) {
          const errorData = await createResponse.json();
          throw new Error(errorData.message || 'Failed to create profile');
        }
        
        creator = await createResponse.json();
      } else {
        const updateResponse = await apiRequest('PATCH', `/api/creators/${creator.id}`, {
          name: username.trim() || null,
          bio: bio.trim() || null,
          avatar: profileImageUrl || null,
          walletAddress: walletAddress.trim() || null,
        });
        
        if (!updateResponse.ok) {
          const errorData = await updateResponse.json();
          throw new Error(errorData.message || 'Failed to update profile');
        }
        
        creator = await updateResponse.json();
      }

      await queryClient.invalidateQueries({ queryKey: ['/api/creators/address', address] });
      await queryClient.invalidateQueries({ queryKey: ['/api/creators'] });
      await queryClient.invalidateQueries({ queryKey: ["/api/coins"] });

      toast({
        title: "Profile updated",
        description: "Your profile has been updated successfully",
      });

      setIsEditModalOpen(false);
    } catch (error) {
      console.error('Profile update error:', error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to update profile",
        variant: "destructive",
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  if (!authenticated) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] p-8">
        <div className="text-center">
          <div className="w-16 h-16 bg-muted/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <UserIcon className="w-8 h-8 text-muted-foreground" />
          </div>
          <h2 className="text-2xl font-bold text-foreground mb-2" data-testid="text-connect-wallet">Connect Your Wallet</h2>
          <p className="text-muted-foreground">
            Please connect your wallet to view your profile
          </p>
        </div>
      </div>
    );
  }

  if (isLoadingCreatorData) {
    return (
      <div className="max-w-2xl mx-auto p-4">
        <div className="flex items-center justify-between mb-6">
          <Skeleton className="h-8 w-8 rounded-lg" />
          <Skeleton className="h-6 w-32" />
          <div className="flex gap-2">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-8 w-8 rounded-lg" />
          </div>
        </div>
        <div className="flex flex-col items-center text-center mb-6">
          <Skeleton className="w-24 h-24 rounded-full mb-4" />
          <Skeleton className="h-6 w-40 mb-2" />
          <Skeleton className="h-4 w-24 mb-4" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto pb-20">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border">
        <button onClick={() => window.history.back()} className="p-2 hover:bg-muted rounded-lg">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M15 18l-6-6 6-6"/>
          </svg>
        </button>
        <h1 className="text-lg font-semibold" data-testid="text-username">
          {creatorData?.name || formatAddress(address || '')}
        </h1>
        <div className="flex gap-2">
          <button onClick={() => setLocation('/notifications')} className="p-2 hover:bg-muted rounded-lg">
            <Bell className="w-5 h-5" />
          </button>
          <button onClick={handleShare} className="p-2 hover:bg-muted rounded-lg">
            <Share2 className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Profile Section */}
      <div className="flex flex-col items-center text-center py-6 px-4">
        {/* Avatar */}
        {profileImageUrl ? (
          <img
            src={profileImageUrl}
            alt="Profile"
            className="w-24 h-24 rounded-full border-2 border-border object-cover mb-4"
            data-testid="img-profile-avatar"
          />
        ) : (
          <div
            className="w-24 h-24 rounded-full border-2 border-border bg-cover bg-center mb-4"
            style={{ backgroundImage: `url(${avatarSvg})` }}
            data-testid="img-profile-avatar"
          />
        )}

        {/* Username with verification */}
        <div className="flex items-center gap-1 mb-1">
          <h2 className="text-base font-semibold">
            @{creatorData?.name || address?.slice(2, 10)}
          </h2>
          {creatorData?.verified === "true" && (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <circle cx="8" cy="8" r="8" fill="#20D5EC"/>
              <path d="M6.5 8.5L7.5 9.5L10 7" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          )}
        </div>

        {/* Stats */}
        <div className="flex items-center gap-4 mb-4">
          <div>
            <div className="text-lg font-bold" data-testid="text-posts">
              {isLoadingCoins ? '-' : createdCoins.length}
            </div>
            <div className="text-xs text-muted-foreground">Posts</div>
          </div>
          <div>
            <div className="text-lg font-bold" data-testid="text-followers">
              {followersCount}
            </div>
            <div className="text-xs text-muted-foreground">Followers</div>
          </div>
          <div>
            <div className="text-lg font-bold" data-testid="text-following">
              {followingCount}
            </div>
            <div className="text-xs text-muted-foreground">Following</div>
          </div>
          <div>
            <div className="text-lg font-bold" data-testid="text-market-cap">
              {isLoadingStats ? '-' : totalMarketCap >= 1000000
                ? `${(totalMarketCap / 1000000).toFixed(1)}M`
                : totalMarketCap >= 1000
                  ? `${(totalMarketCap / 1000).toFixed(1)}K`
                  : totalMarketCap.toFixed(0)}
            </div>
            <div className="text-xs text-muted-foreground">MC</div>
          </div>
          <div>
            <div className="text-lg font-bold text-green-500" data-testid="text-earnings">
              {isLoadingStats ? '-' : formatSmartCurrency(totalEarnings)}
            </div>
            <div className="text-xs text-muted-foreground">Earn</div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 mb-4 w-full max-w-sm">
          <Button
            onClick={() => setIsEditModalOpen(true)}
            className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-lg h-9 text-sm"
            data-testid="button-edit-profile"
          >
            Edit Profile
          </Button>
          <Button
            onClick={() => setLocation('/settings')}
            variant="outline"
            size="icon"
            className="rounded-lg h-9 w-9"
            data-testid="button-settings"
          >
            <Settings className="w-4 h-4" />
          </Button>
          <Button
            onClick={handleCopyAddress}
            variant="outline"
            size="icon"
            className="rounded-lg h-9 w-9"
            data-testid="button-copy-address"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          </Button>
        </div>

        {/* Bio */}
        {creatorData?.bio && (
          <p className="text-sm text-foreground mb-2 max-w-md" data-testid="text-bio">
            {creatorData.bio}
          </p>
        )}

        {/* Social Links */}
        {creatorData?.name && (
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <span>instagram @{creatorData.name}</span>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center border-b border-border">
        <button
          onClick={() => setSelectedTab("coins")}
          className={`flex-1 flex items-center justify-center gap-2 py-3 ${
            selectedTab === "coins"
              ? "text-foreground border-b-2 border-foreground"
              : "text-muted-foreground"
          }`}
        >
          <Grid3x3 className="w-4 h-4" />
        </button>
        <button
          onClick={() => setSelectedTab("liked")}
          className={`flex-1 flex items-center justify-center gap-2 py-3 ${
            selectedTab === "liked"
              ? "text-foreground border-b-2 border-foreground"
              : "text-muted-foreground"
          }`}
        >
          <Heart className="w-4 h-4" />
        </button>
        <button
          onClick={() => setSelectedTab("saved")}
          className={`flex-1 flex items-center justify-center gap-2 py-3 ${
            selectedTab === "saved"
              ? "text-foreground border-b-2 border-foreground"
              : "text-muted-foreground"
          }`}
        >
          <Bookmark className="w-4 h-4" />
        </button>
      </div>

      {/* Content Grid */}
      {isLoadingCoins ? (
        <div className="grid grid-cols-3 gap-1 p-1">
          {[...Array(9)].map((_, i) => (
            <div key={i} className="aspect-square bg-muted/20 animate-pulse"></div>
          ))}
        </div>
      ) : displayedCoins.length === 0 ? (
        <div className="text-center py-16">
          <div className="w-16 h-16 bg-muted/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <Grid3x3 className="w-8 h-8 text-muted-foreground" />
          </div>
          <h3 className="text-xl font-bold text-foreground mb-2" data-testid="text-no-coins">No coins created yet</h3>
          <p className="text-muted-foreground">Start creating your first coin!</p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1 p-1">
          {displayedCoins.map((coin) => (
            <div
              key={coin.id}
              className="aspect-square relative cursor-pointer group overflow-hidden"
              onClick={() => setLocation(`/coins/${coin.id}`)}
            >
              {coin.imageUrl ? (
                <img
                  src={coin.imageUrl}
                  alt={coin.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center">
                  <span className="text-2xl font-bold text-primary/40">
                    {coin.symbol.slice(0, 2)}
                  </span>
                </div>
              )}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <div className="text-white text-xs font-semibold flex items-center gap-1">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="white">
                    <path d="M8 2L9.5 6.5L14 8L9.5 9.5L8 14L6.5 9.5L2 8L6.5 6.5L8 2Z"/>
                  </svg>
                  {coin.name}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit Profile Modal */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent className="sm:max-w-[380px] rounded-2xl p-5">
          <DialogHeader className="pb-1">
            <DialogTitle className="text-base font-semibold">Edit Profile</DialogTitle>
          </DialogHeader>
          <div className="space-y-2.5">
            <div>
              <label className="text-xs font-medium mb-1 block text-muted-foreground">Profile Image</label>
              <Input
                type="file"
                accept="image/*"
                onChange={handleImageChange}
                disabled={isUploadingImage || isSavingProfile}
                data-testid="input-profile-image"
                className="h-8 text-xs"
              />
              {isUploadingImage && (
                <div className="flex items-center gap-1.5 mt-1">
                  <div className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  <p className="text-xs text-muted-foreground">Uploading image...</p>
                </div>
              )}
            </div>

            <div>
              <label className="text-xs font-medium mb-1 block text-muted-foreground">Username</label>
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Your username"
                data-testid="input-username"
                disabled={isSavingProfile}
                className="h-8 text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-medium mb-1 block text-muted-foreground">Bio</label>
              <Textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell us about yourself..."
                rows={2}
                data-testid="input-bio"
                disabled={isSavingProfile}
                className="text-sm resize-none min-h-[60px]"
              />
            </div>

            <div>
              <label className="text-xs font-medium mb-1 block text-muted-foreground">
                Wallet Address (for rewards)
              </label>
              <Input
                value={walletAddress}
                onChange={(e) => setWalletAddress(e.target.value)}
                placeholder="0x..."
                data-testid="input-wallet-address"
                disabled={isSavingProfile}
                className="h-8 text-sm font-mono"
              />
              <p className="text-[10px] text-muted-foreground mt-1">
                This address will receive your onchain trade rewards
              </p>
            </div>

            <Button
              onClick={handleSaveProfile}
              className="w-full h-9 relative rounded-full"
              data-testid="button-save-profile"
              disabled={isUploadingImage || isSavingProfile}
            >
              {isSavingProfile && (
                <div className="absolute left-3 w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
              )}
              <span className={isSavingProfile ? "ml-5" : ""}>
                {isSavingProfile ? "Saving profile..." : "Save Changes"}
              </span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
