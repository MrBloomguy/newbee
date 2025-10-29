import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { uploadToIPFS } from "@/lib/pinata";
import { Loader2, ExternalLink, Sparkles } from "lucide-react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { createWalletClient, custom, createPublicClient, http, type Address } from "viem";
import { baseSepolia } from "viem/chains";
import { createCoinOnBaseSepolia, generateCoinSymbol } from "@/lib/zora-coins";
import confetti from "canvas-confetti";

interface ContentPreviewProps {
  scrapedData: any;
  onCoinCreated: () => void;
}

export default function ContentPreview({ scrapedData, onCoinCreated }: ContentPreviewProps) {
  const { toast } = useToast();
  const { authenticated, user } = usePrivy();
  const { wallets } = useWallets();

  const walletAddress = user?.wallet?.address as Address | undefined;
  const privyWallet = wallets[0];

  // Auto-generate symbol from platform/channel/content - NON-EDITABLE
  const coinSymbol = generateCoinSymbol({
    platform: scrapedData.platform,
    author: scrapedData.author,
    title: scrapedData.title,
    url: scrapedData.url,
  });

  const createCoinMutation = useMutation({
    mutationFn: async () => {
      if (!walletAddress || !privyWallet) {
        throw new Error("Please connect your wallet to create a coin");
      }

      console.log("🚀 Starting coin creation process...");
      console.log("📋 Content data:", {
        title: scrapedData.title,
        symbol: coinSymbol,
        platform: scrapedData.platform,
      });

      // 1. Upload metadata to IPFS
      const metadata = {
        name: scrapedData.title,
        symbol: coinSymbol,
        description: scrapedData.description || `A coin representing ${scrapedData.title}`,
        image: scrapedData.image || "",
        external_url: scrapedData.url || "",
        attributes: {
          platform: scrapedData.platform,
          author: scrapedData.author,
          publishDate: scrapedData.publishDate,
          contentType: scrapedData.type,
        },
      };

      console.log("📤 Uploading metadata to IPFS...");
      const ipfsUri = await uploadToIPFS(metadata);
      console.log("✅ Metadata uploaded:", ipfsUri);

      // 2. Create coin record in database (pending status)
      console.log("💾 Creating database record...");
      const createdCoin = await apiRequest("POST", "/api/coins", {
        name: scrapedData.title,
        symbol: coinSymbol,
        creator_wallet: walletAddress,
        status: 'pending' as const,
        ipfsUri: ipfsUri,
        image: scrapedData.image || "",
        description: scrapedData.description || `A coin representing ${scrapedData.title}`,
      });

      const createdCoinJson = await createdCoin.json();
      console.log("✅ Database record created:", createdCoinJson.id);

      // 3. Get wallet client for signing
      const provider = await privyWallet.getEthereumProvider();
      const walletClient = createWalletClient({
        account: walletAddress,
        chain: baseSepolia,
        transport: custom(provider),
      });

      // 4. Create public client for reading blockchain state
      const publicClient = createPublicClient({
        chain: baseSepolia,
        transport: http(),
      });

      // 5. Deploy coin to Base Sepolia using direct contract call (no SDK)
      console.log("🪙 Deploying coin to Base Sepolia blockchain...");
      const deployResult = await createCoinOnBaseSepolia(
        {
          creator: walletAddress,
          name: scrapedData.title,
          symbol: coinSymbol,
          metadataUri: ipfsUri,
          platformReferrer: import.meta.env.VITE_ADMIN_REFERRAL_ADDRESS as Address | undefined,
          startingMarketCap: "LOW", // Default to LOW for most coins
        },
        walletClient,
        publicClient
      );

      console.log("✅ Coin deployed successfully!");
      console.log("📍 Contract address:", deployResult.address);
      console.log("🔗 Transaction hash:", deployResult.hash);

      // 6. Update database with deployment info
      console.log("💾 Updating database with deployment info...");
      await apiRequest("PATCH", `/api/coins/${createdCoinJson.id}`, {
        address: deployResult.address,
        chainId: baseSepolia.id.toString(),
        status: 'active' as const,
        createdAt: deployResult.createdAt,
      });

      console.log("🎉 Coin creation complete!");
      return { 
        coin: { 
          ...createdCoinJson, 
          address: deployResult.address, 
          status: 'active',
          chainId: baseSepolia.id.toString(),
        } 
      };
    },
    onSuccess: (data) => {
      toast({ 
        title: "🎉 Coin Created Successfully!", 
        description: `${data.coin.symbol} is now live on Base Sepolia testnet` 
      });
      confetti({
        particleCount: 150,
        spread: 100,
        origin: { y: 0.6 }
      });
      queryClient.invalidateQueries({ queryKey: ["/api/coins"] });
      onCoinCreated();
    },
    onError: (error: Error) => {
      console.error("❌ Coin creation failed:", error);
      toast({ 
        title: "Coin creation failed", 
        description: error.message, 
        variant: "destructive" 
      });
    },
  });

  return (
    <div className="space-y-4">
      {/* Compact preview card */}
      <div className="flex gap-3">
        {/* Image thumbnail - compact */}
        {scrapedData.image && (
          <div className="flex-shrink-0">
            <img 
              src={scrapedData.image} 
              alt={scrapedData.title} 
              className="w-20 h-20 object-cover rounded-lg border border-border"
            />
          </div>
        )}

        {/* Content info - compact */}
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-sm text-foreground truncate">
            {scrapedData.title}
          </h3>
          {scrapedData.description && (
            <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
              {scrapedData.description}
            </p>
          )}

          {/* Metadata row */}
          <div className="flex items-center gap-2 mt-2">
            {scrapedData.platform && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary">
                {scrapedData.platform}
              </span>
            )}
            {scrapedData.author && (
              <span className="text-xs text-muted-foreground truncate">
                by {scrapedData.author}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Auto-generated symbol display - non-editable */}
      <div className="bg-muted/30 rounded-lg p-3 border border-border/50">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1">
              Auto-Generated Symbol
            </p>
            <p className="text-lg font-bold text-foreground">
              ${coinSymbol}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Based on {scrapedData.author || scrapedData.platform || 'content name'}
            </p>
          </div>
          <Sparkles className="w-5 h-5 text-primary" />
        </div>
      </div>

      {/* Network info */}
      <div className="flex items-center justify-between text-xs text-muted-foreground bg-muted/20 rounded-lg p-2">
        <span>Network: Base Sepolia (Testnet)</span>
        <span>Currency: ETH</span>
      </div>

      {/* Create button */}
      <Button
        onClick={() => createCoinMutation.mutate()}
        disabled={createCoinMutation.isPending || !walletAddress}
        className="w-full h-11 bg-gradient-to-r from-primary to-primary hover:from-primary/90 hover:to-primary/80 font-semibold"
        data-testid="button-create-coin"
      >
        {createCoinMutation.isPending ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            Creating Coin...
          </>
        ) : !walletAddress ? (
          "Connect Wallet to Create"
        ) : (
          <>
            <Sparkles className="w-4 h-4 mr-2" />
            Create ${coinSymbol} Coin
          </>
        )}
      </Button>

      {/* Source link */}
      {scrapedData.url && (
        <a
          href={scrapedData.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ExternalLink className="w-3 h-3" />
          View original content
        </a>
      )}
    </div>
  );
}