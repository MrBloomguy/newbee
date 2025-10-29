import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { usePrivy } from "@privy-io/react-auth";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import type { Notification } from "@shared/schema";

const NotificationIcon = ({ className }: { className?: string }) => (
  <svg width="18" height="20" viewBox="0 0 18 20" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
    <path d="M5.35206 18.242C5.78721 18.7922 6.34171 19.2364 6.97367 19.541C7.60564 19.8455 8.29855 20.0025 9.00006 20C9.70158 20.0025 10.3945 19.8455 11.0264 19.541C11.6584 19.2364 12.2129 18.7922 12.6481 18.242C10.2271 18.5702 7.77299 18.5702 5.35206 18.242ZM15.7501 7V7.704C15.7501 8.549 15.9901 9.375 16.4421 10.078L17.5501 11.801C18.5611 13.375 17.7891 15.514 16.0301 16.011C11.4338 17.313 6.56631 17.313 1.97006 16.011C0.211062 15.514 -0.560938 13.375 0.450062 11.801L1.55806 10.078C2.01164 9.36936 2.25217 8.54537 2.25106 7.704V7C2.25106 3.134 5.27306 0 9.00006 0C12.7271 0 15.7501 3.134 15.7501 7Z" fill="currentColor"/>
  </svg>
);

export function NotificationBell() {
  const { authenticated, user } = usePrivy();
  const { toast } = useToast();
  const previousNotificationIds = useRef<Set<string>>(new Set());

  const userAddress = user?.wallet?.address;

  const { data: notifications = [] } = useQuery<Notification[]>({
    queryKey: [`/api/notifications/${userAddress}`],
    enabled: authenticated && !!userAddress,
    refetchInterval: 10000,
  });

  // Show toast for new notifications
  useEffect(() => {
    if (!notifications.length) return;

    if (previousNotificationIds.current.size === 0) {
      previousNotificationIds.current = new Set(notifications.map((n) => n.id));
      return;
    }

    const newNotifications = notifications.filter(
      (n) => !previousNotificationIds.current.has(n.id),
    );

    newNotifications.forEach((notification) => {
      const icons: Record<string, string> = {
        referral: "🎁",
        reward: "🏆",
        trade: "📈",
        streak: "🔥",
        welcome: "👋",
        admin: "💬",
        milestone: "🎯",
        follower: "👥",
        points_earned: "⭐",
        trade_completed: "✅",
      };
      const emoji = icons[notification.type] || "🔔";

      toast({
        title: `${emoji} ${notification.title}`,
        description: notification.message,
        duration: 4000,
      });
    });

    previousNotificationIds.current = new Set(notifications.map((n) => n.id));
  }, [notifications, toast]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  if (!authenticated) return null;

  return (
    <Link href="/notifications">
      <Button variant="ghost" size="icon" className="relative" data-testid="button-notifications">
        <NotificationIcon className="h-5 w-5" />
        {unreadCount > 0 && (
          <Badge
            variant="destructive"
            className="absolute -top-0.5 -right-0.5 h-4 w-4 flex items-center justify-center p-0 text-[10px] min-w-4"
            data-testid="badge-notification-count"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </Badge>
        )}
      </Button>
    </Link>
  );
}
