import { Router } from 'express';
import { Storage } from '../storage';

// Note: keep types loose here to avoid coupling to schema type mismatches in runtime

const ADMIN_EMAIL = 'bloombetgaming@gmail.com';

export function createAdminRouter(storage: Storage) {
  const router = Router();

  // Middleware to check admin status
  const requireAdmin = (req: any, res: any, next: any) => {
    // Check if session exists and user is admin
    const isAdmin = req.session?.user?.isAdmin === true;
    
    if (!isAdmin) {
      console.error('[ADMIN] Unauthorized access attempt. Session user:', req.session?.user);
      return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    
    next();
  };

  // Admin login endpoint (no password required for admin email)
  router.post('/login', async (req, res) => {
    try {
      const { email } = req.body;

      if (!email) {
        return res.status(400).json({ error: 'Email is required' });
      }

      // Check if this is the admin email
      if (email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
        return res.status(403).json({ error: 'Not authorized as admin' });
      }

      // Get or create admin creator (using pseudo-address based on email)
      const adminAddress = `admin_${email.toLowerCase().replace('@', '_at_').replace(/\./g, '_')}`;
      let adminCreator = await storage.getCreatorByAddress(adminAddress);
      
      if (!adminCreator) {
        // Create admin creator if doesn't exist
        adminCreator = await storage.createCreator({
          address: adminAddress,
          name: 'Platform Admin',
          bio: 'Administrator account',
          totalCoins: '0',
          totalVolume: '0',
          followers: '0',
        } as any);
      }

      // Set session
      if (!req.session) {
        req.session = {} as any;
      }
      req.session.user = {
        id: adminCreator.id,
        email: email,
        username: 'admin',
        address: adminAddress,
        isAdmin: true,
      };

      res.json({ 
        success: true, 
        user: {
          id: adminCreator.id,
          email: email,
          username: 'admin',
          isAdmin: true,
        }
      });
    } catch (error) {
      console.error('[ADMIN] Login failed:', error);
      res.status(500).json({ error: 'Login failed', details: error instanceof Error ? error.message : String(error) });
    }
  });

  // Check admin session
  router.get('/session', (req, res) => {
    if (req.session?.user?.isAdmin) {
      res.json({ 
        authenticated: true, 
        user: req.session.user 
      });
    } else {
      res.json({ authenticated: false });
    }
  });

  // Moderate user
  router.post('/moderate', requireAdmin, async (req, res) => {
    try {
      const { address, type, duration, reason } = req.body;

      // Get creator by address
      const creator = await storage.getCreatorByAddress(address);
      if (!creator) {
        return res.status(404).json({ error: 'User not found' });
      }

      const action = { type, duration, reason } as any;

      await storage.moderateUser(creator.id, action as any);
      res.json({ success: true });
    } catch (error) {
      console.error('Moderation failed:', error);
      res.status(500).json({ error: 'Failed to moderate user' });
    }
  });

  // Test notifications
  router.post('/test-notification', requireAdmin, async (req, res) => {
    try {
      console.log('[ADMIN] Test notification request:', req.body);
      const { type, title: rawTitle, message: rawMessage, address, userId } = req.body;

      // Provide safe defaults so admin testing UI can send minimal payloads
      const title = rawTitle || `Test: ${type || 'notification'}`;
      const message = rawMessage || `This is a test ${type || 'notification'} from admin`;

      console.log('[ADMIN] Sending notification:', { type, title, message, target: userId || address });

      // Determine target - support 'all', address, or userId (client sends userId)
      if (address === 'all' || userId === 'all') {
        // Send to all users
        console.log('[ADMIN] Sending to all creators');
        const creators = await storage.getAllCreators();
        console.log(`[ADMIN] Found ${creators.length} creators`);

        const promises = creators.map(creator => {
          console.log(`[ADMIN] Creating notification for creator: ${creator.address}`);
          return storage.createNotification({
            userId: creator.address,
            type: type,
            title,
            message,
            metadata: { isTest: true },
            read: false,
          } as any);
        });
        await Promise.all(promises);
        console.log(`[ADMIN] Successfully sent ${promises.length} notifications`);
      } else {
        // If userId provided, send to that user; otherwise try address
        const target = userId || address;
        if (!target) {
          console.error('[ADMIN] Missing target address or userId');
          return res.status(400).json({ error: 'Missing target address or userId' });
        }

        console.log(`[ADMIN] Sending notification to: ${target}`);
        await storage.createNotification({
          userId: target,
          type: type,
          title,
          message,
          metadata: { isTest: true },
          read: false,
        } as any);
        console.log('[ADMIN] Notification sent successfully');
      }

      res.json({ success: true });
    } catch (error) {
      console.error('[ADMIN] Notification test failed with error:', error);
      console.error('[ADMIN] Error stack:', error instanceof Error ? error.stack : 'No stack trace');
      res.status(500).json({ 
        error: 'Failed to send test notification',
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  // Alias for client compatibility
  router.post('/trigger-notification', requireAdmin, async (req, res) => {
    // Reuse the test-notification handler logic by calling the same route handler
    // Simpler: forward the request body to storage.createNotification(s) similar to /test-notification
    try {
      const { type, title: rawTitle, message: rawMessage, address, userId } = req.body;
      const title = rawTitle || `Trigger: ${type || 'notification'}`;
      const message = rawMessage || `Triggered ${type || 'notification'} from admin`;

      if (address === 'all' || userId === 'all') {
        const creators = await storage.getAllCreators();
        await Promise.all(
          creators.map((creator) =>
            storage.createNotification({ userId: creator.address, type, title, message, metadata: { isTest: true }, read: false } as any)
          )
        );
      } else {
        const target = userId || address;
        if (!target) return res.status(400).json({ error: 'Missing target address or userId' });

        await storage.createNotification({ userId: target, type, title, message, metadata: { isTest: true }, read: false } as any);
      }

      res.json({ success: true });
    } catch (error) {
      console.error('Trigger notification failed:', error);
      res.status(500).json({ error: 'Failed to trigger notification' });
    }
  });

  // Hide a coin (mark as hidden)
  router.post('/hide-coin/:id', requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const coin = await storage.updateCoin(id, { hidden: true } as any);
      if (!coin) return res.status(404).json({ error: 'Coin not found' });
      res.json(coin);
    } catch (error) {
      console.error('Hide coin failed:', error);
      res.status(500).json({ error: 'Failed to hide coin' });
    }
  });

  // Admin create coin (does not add admin to creator list if admin lists a coin)
  router.post('/create-coin', requireAdmin, async (req, res) => {
    try {
      const coinData = req.body;

      // Allow admin to specify a creatorAddress; if omitted, do not auto-create a creator
      const creatorAddress = coinData.creatorAddress || coinData.creator_wallet || null;

      const insert = {
        name: coinData.name,
        symbol: coinData.symbol,
        address: coinData.address || null,
        creator_wallet: creatorAddress,
        status: coinData.status || 'active',
        ipfs_uri: coinData.ipfsUri || coinData.ipfs_uri || null,
        chain_id: coinData.chainId || coinData.chain_id || null,
        image: coinData.image || null,
        description: coinData.description || null,
        created_at: new Date().toISOString(),
      };

      const coin = await storage.createCoin(insert as any);

      // If a creatorAddress was provided, create or update the creator's stats but do not mark admin as creator
      if (creatorAddress) {
        let creator = await storage.getCreatorByAddress(creatorAddress);
        if (!creator) {
          await storage.createCreator({ address: creatorAddress } as any);
        } else {
          const newTotal = (parseInt(creator.totalCoins || '0') + 1).toString();
          await storage.updateCreator(creator.id, { totalCoins: newTotal } as any);
        }
      }

      res.json(coin);
    } catch (error) {
      console.error('Admin create coin failed:', error);
      res.status(500).json({ error: 'Failed to create coin' });
    }
  });

  // Show a coin (unhide)
  router.post('/show-coin/:id', requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const coin = await storage.updateCoin(id, { hidden: false } as any);
      if (!coin) return res.status(404).json({ error: 'Coin not found' });
      res.json(coin);
    } catch (error) {
      console.error('Show coin failed:', error);
      res.status(500).json({ error: 'Failed to show coin' });
    }
  });

  // Remove a coin (soft-delete by setting status)
  router.post('/remove-coin/:id', requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const coin = await storage.updateCoin(id, { status: 'removed' } as any);
      if (!coin) return res.status(404).json({ error: 'Coin not found' });
      res.json({ success: true });
    } catch (error) {
      console.error('Remove coin failed:', error);
      res.status(500).json({ error: 'Failed to remove coin' });
    }
  });

  // Hide a creator (soft-restrict using moderation)
  router.post('/hide-creator/:address', requireAdmin, async (req, res) => {
    try {
      const { address } = req.params;
      if (!address) return res.status(400).json({ error: 'Missing creator address' });

      const creator = await storage.getCreatorByAddress(address);
      if (!creator) return res.status(404).json({ error: 'Creator not found' });

      // Use moderation to restrict the creator account
      await storage.moderateUser(creator.id, { type: 'restrict', reason: 'Hidden by admin', duration: 0 } as any);
      res.json({ success: true });
    } catch (error) {
      console.error('Hide creator failed:', error);
      res.status(500).json({ error: 'Failed to hide creator' });
    }
  });

  // Remove a creator (ban)
  router.post('/remove-creator/:address', requireAdmin, async (req, res) => {
    try {
      const { address } = req.params;
      if (!address) return res.status(400).json({ error: 'Missing creator address' });

      const creator = await storage.getCreatorByAddress(address);
      if (!creator) return res.status(404).json({ error: 'Creator not found' });

      await storage.moderateUser(creator.id, { type: 'ban', reason: 'Removed by admin' } as any);
      res.json({ success: true });
    } catch (error) {
      console.error('Remove creator failed:', error);
      res.status(500).json({ error: 'Failed to remove creator' });
    }
  });

  // Gift E1XP points to users
  router.post('/gift-e1xp', requireAdmin, async (req, res) => {
    try {
      const { recipients, amount, reason, all } = req.body;

      if (!amount || isNaN(parseInt(amount))) {
        return res.status(400).json({ error: 'Valid amount is required' });
      }

      const pointsAmount = parseInt(amount);
      let successCount = 0;
      let failCount = 0;

      if (all) {
        // Gift to all users
        const creators = await storage.getAllCreators();
        console.log(`[ADMIN] Gifting ${pointsAmount} E1XP to ${creators.length} users`);

        for (const creator of creators) {
          try {
            await storage.addPoints(creator.address, pointsAmount, reason || 'Admin gift');

            // Create notification for the gift
            await storage.createNotification({
              userId: creator.address,
              type: 'reward',
              title: '🎁 Admin Gift Received!',
              message: `You received ${pointsAmount} E1XP! ${reason ? reason : 'Thank you for being part of the community!'}`,
              amount: pointsAmount.toString(),
              read: false,
            } as any);

            successCount++;
          } catch (error) {
            console.error(`[ADMIN] Failed to gift to ${creator.address}:`, error);
            failCount++;
          }
        }
      } else if (recipients && Array.isArray(recipients)) {
        // Gift to specific recipients
        console.log(`[ADMIN] Gifting ${pointsAmount} E1XP to ${recipients.length} specific users`);

        for (const address of recipients) {
          try {
            await storage.addPoints(address, pointsAmount, reason || 'Admin gift');

            // Create notification for the gift
            await storage.createNotification({
              userId: address,
              type: 'reward',
              title: '🎁 Admin Gift Received!',
              message: `You received ${pointsAmount} E1XP! ${reason ? reason : 'Thank you for being part of the community!'}`,
              amount: pointsAmount.toString(),
              read: false,
            });

            successCount++;
          } catch (error) {
            console.error(`[ADMIN] Failed to gift to ${address}:`, error);
            failCount++;
          }
        }
      } else {
        return res.status(400).json({ error: 'Must specify recipients or set all to true' });
      }

      console.log(`[ADMIN] E1XP gift complete: ${successCount} success, ${failCount} failed`);
      res.json({ success: true, recipients: successCount, failed: failCount });
    } catch (error) {
      console.error('[ADMIN] Gift E1XP failed with error:', error);
      console.error('[ADMIN] Error stack:', error instanceof Error ? error.stack : 'No stack trace');
      res.status(500).json({ 
        error: 'Failed to gift E1XP',
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  // Get moderation history
  router.get('/moderation-history/:address', requireAdmin, async (req, res) => {
    try {
      const creator = await storage.getCreatorByAddress(req.params.address);
      if (!creator) {
        return res.status(404).json({ error: 'User not found' });
      }

      const history = await storage.getModerationHistory(creator.id);
      res.json(history);
    } catch (error) {
      console.error('Failed to get moderation history:', error);
      res.status(500).json({ error: 'Failed to get moderation history' });
    }
  });

  // Get user rewards tracking (Zora + E1XP)
  router.get('/user-rewards', requireAdmin, async (req, res) => {
    try {
      // Get all creators
      const creators = await storage.getAllCreators();
      
      // Get rewards data for each creator
      const userRewards = await Promise.all(
        creators.map(async (creator) => {
          // Get Zora rewards (from rewards table)
          const zoraRewards = await storage.getRewardsByCreator(creator.address);
          
          // Get E1XP rewards
          const e1xpRewards = await storage.getE1xpRewardsByUser(creator.id);
          
          // Calculate totals
          const totalZoraRewards = zoraRewards.reduce((sum, reward) => 
            sum + parseFloat(reward.rewardAmount || '0'), 0
          );
          
          const totalE1XPRewards = e1xpRewards.reduce((sum, reward) => 
            sum + parseFloat(reward.amount || '0'), 0
          );
          
          return {
            userId: creator.id,
            username: creator.name || creator.address,
            address: creator.address,
            zoraRewards: {
              total: totalZoraRewards.toFixed(4),
              count: zoraRewards.length,
              rewards: zoraRewards,
            },
            e1xpRewards: {
              total: totalE1XPRewards,
              count: e1xpRewards.length,
              rewards: e1xpRewards,
            },
            totalPoints: parseInt(creator.points || '0'),
          };
        })
      );
      
      res.json({ users: userRewards });
    } catch (error) {
      console.error('[ADMIN] Get user rewards failed:', error);
      res.status(500).json({ error: 'Failed to fetch user rewards', details: error instanceof Error ? error.message : String(error) });
    }
  });

  // Get platform fees and trade fees tracking
  router.get('/fees-tracking', requireAdmin, async (req, res) => {
    try {
      // Get all rewards to calculate fees
      const allRewards = await storage.getAllRewards();
      
      // Separate platform fees and trade fees
      const platformFees = allRewards.filter(r => r.type === 'platform');
      const tradeFees = allRewards.filter(r => r.type === 'trade');
      
      // Calculate totals
      const totalPlatformFees = platformFees.reduce((sum, reward) => 
        sum + parseFloat(reward.rewardAmount || '0'), 0
      );
      
      const totalTradeFees = tradeFees.reduce((sum, reward) => 
        sum + parseFloat(reward.rewardAmount || '0'), 0
      );
      
      // Group by coin for detailed breakdown
      const feesByCoin = allRewards.reduce((acc: any, reward) => {
        const coinSymbol = reward.coinSymbol || 'Unknown';
        if (!acc[coinSymbol]) {
          acc[coinSymbol] = {
            coinAddress: reward.coinAddress,
            coinSymbol,
            platformFees: 0,
            tradeFees: 0,
            totalFees: 0,
            transactionCount: 0,
          };
        }
        
        const amount = parseFloat(reward.rewardAmount || '0');
        if (reward.type === 'platform') {
          acc[coinSymbol].platformFees += amount;
        } else if (reward.type === 'trade') {
          acc[coinSymbol].tradeFees += amount;
        }
        acc[coinSymbol].totalFees += amount;
        acc[coinSymbol].transactionCount += 1;
        
        return acc;
      }, {});
      
      res.json({
        summary: {
          totalPlatformFees: totalPlatformFees.toFixed(4),
          totalTradeFees: totalTradeFees.toFixed(4),
          totalFees: (totalPlatformFees + totalTradeFees).toFixed(4),
          platformFeeCount: platformFees.length,
          tradeFeeCount: tradeFees.length,
          totalTransactions: allRewards.length,
        },
        feesByCoin: Object.values(feesByCoin),
        recentTransactions: allRewards.slice(-20).reverse(), // Last 20 transactions
      });
    } catch (error) {
      console.error('[ADMIN] Get fees tracking failed:', error);
      res.status(500).json({ error: 'Failed to fetch fees tracking', details: error instanceof Error ? error.message : String(error) });
    }
  });

  return router;
}