import { Router } from 'express';
import { Storage } from '../storage';

export function createE1XPRouter(storage: Storage) {
  const router = Router();

  // Get E1XP status (points, streak, etc)
  router.get('/status', async (req, res) => {
    try {
      const userAddress = req.headers['x-wallet-address'] as string;
      if (!userAddress) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      let creator = await storage.getCreatorByAddress(userAddress);
      if (!creator) {
        creator = await storage.createCreator({
          address: userAddress,
          points: "0",
        });
      }

      const loginStreak = await storage.getLoginStreak(userAddress);
      const points = parseInt(creator.points || '0');
      const today = new Date().toISOString().split('T')[0];
      const canClaimDaily = loginStreak ? loginStreak.lastLoginDate !== today : true;

      res.json({
        points,
        streak: loginStreak ? parseInt(loginStreak.currentStreak || "0") : 0,
        nextClaimAmount: 10,
        daysUntilBonus: loginStreak ? 7 - (parseInt(loginStreak.currentStreak || "0") % 7) : 7,
        canClaimDaily,
        lastClaimDate: loginStreak?.lastLoginDate
      });
    } catch (error) {
      console.error('Failed to get E1XP status:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Claim daily points
  router.post('/claim-daily', async (req, res) => {
    try {
      const userAddress = req.headers['x-wallet-address'] as string;
      if (!userAddress) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      // Use the login streak check-in
      const result = await storage.checkInStreak(userAddress);
      
      // Send notification
      try {
        const creator = await storage.getCreatorByAddress(userAddress);
        if (creator) {
          const { notificationService } = await import('../notification-service');
          await notificationService.notifyDailyLoginStreak(
            creator.id,
            result.currentStreak,
            result.pointsEarned
          );
        }
      } catch (notifError) {
        console.error('Failed to send notification:', notifError);
        // Continue even if notification fails
      }

      res.json({ 
        pointsEarned: result.pointsEarned,
        streak: result.currentStreak,
        message: 'Daily points claimed successfully!'
      });
    } catch (error: any) {
      console.error('Failed to claim daily points:', error);
      if (error.message && error.message.includes('already checked in')) {
        return res.status(400).json({ error: 'Daily points already claimed today' });
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Award points for other actions
  router.post('/award', async (req, res) => {
    try {
      const { creatorId, amount, reason, type } = req.body;
      
      // Only allow this endpoint for admin users or system actions
      if (!req.session?.user?.isAdmin) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      await storage.awardPoints(creatorId, amount, reason, type);
      res.json({ success: true });
    } catch (error) {
      console.error('Failed to award points:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Get notifications
  router.get('/notifications', async (req, res) => {
    try {
      const userId = req.session?.user?.address;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const notifications = await storage.getUserNotifications(userId);
      res.json(notifications);
    } catch (error) {
      console.error('Failed to get notifications:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Mark notification as read
  router.post('/notifications/:id/read', async (req, res) => {
    try {
      const creatorId = req.session?.user?.id;
      if (!creatorId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      await storage.markNotificationAsRead(req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error('Failed to mark notification as read:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}