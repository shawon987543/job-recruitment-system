
"use client";

import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Bell, Check, CheckCheck, FileText } from "lucide-react";

import { apiRequest } from "@/lib/api";
import {
  connectNotificationSocket,
  disconnectNotificationSocket,
} from "@/lib/notification-socket";

interface Notification {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

interface PaginatedNotificationsResponse {
  items: Notification[];
  hasMore: boolean;
  nextPage: number | null;
}

function formatNotificationDate(date: string) {
  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "";
  }

  return parsedDate.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function AdminNotifications() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [notificationLoading, setNotificationLoading] = useState(true);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const seenNotificationIds = useRef(new Set<number>());

  const pageRef = useRef(1);
  const hasMoreRef = useRef(false);
  const loadingMoreRef = useRef(false);

  // Load the next page of notifications.
  async function loadMoreNotifications() {
    if (loadingMoreRef.current || !hasMoreRef.current) {
      return;
    }

    loadingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const nextPage = pageRef.current + 1;

      const response = (await apiRequest(
        `/notifications/paginated?page=${nextPage}&limit=20`,
      )) as PaginatedNotificationsResponse;

      if (!response || !Array.isArray(response.items)) {
        throw new Error("Invalid notification response.");
      }

      response.items.forEach((notification) => {
        seenNotificationIds.current.add(notification.id);
      });

      setNotifications((previous) => {
        const existingIds = new Set(
          previous.map((item) => item.id),
        );

        const newItems = response.items.filter(
          (item) => !existingIds.has(item.id),
        );

        return [...previous, ...newItems];
      });

      pageRef.current = nextPage;
      hasMoreRef.current = response.hasMore;
      setHasMore(response.hasMore);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not load more notifications.",
      );
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }

  // Load initial notifications and connect Socket.IO.
  useEffect(() => {
    let isMounted = true;

    async function loadNotifications() {
      try {
        const [notificationData, countData] = await Promise.all([
          apiRequest("/notifications/paginated?page=1&limit=20"),
          apiRequest("/notifications/unread-count"),
        ]);

        if (!isMounted) return;

        const response =
          notificationData as PaginatedNotificationsResponse;

        if (!response || !Array.isArray(response.items)) {
          throw new Error("Invalid notification response.");
        }

        response.items.forEach((notification) => {
          seenNotificationIds.current.add(notification.id);
        });

        // Keep any real-time notifications received during initial loading.
        setNotifications((previous) => {
          const initialIds = new Set(
            response.items.map((item) => item.id),
          );

          const realtimeNotifications = previous.filter(
            (item) => !initialIds.has(item.id),
          );

          return [...realtimeNotifications, ...response.items];
        });

        pageRef.current = 1;
        hasMoreRef.current = response.hasMore;
        setHasMore(response.hasMore);

        setUnreadCount(Number(countData) || 0);
      } catch (error) {
        console.error(
          "Failed to load Super Admin notifications:",
          error,
        );
      } finally {
        if (isMounted) {
          setNotificationLoading(false);
        }
      }
    }

    void loadNotifications();

    const accessToken = sessionStorage.getItem("access_token");

    if (accessToken) {
      const socket = connectNotificationSocket(accessToken);

      const handleNewNotification = (
        notification: Notification,
      ) => {
        if (seenNotificationIds.current.has(notification.id)) {
          return;
        }

        seenNotificationIds.current.add(notification.id);

        setNotifications((previous) => [
          notification,
          ...previous,
        ]);

        if (!notification.isRead) {
          setUnreadCount((previous) => previous + 1);
        }

        toast.custom(
          (t) => (
            <div
              style={{
                background: "#ffffff",
                color: "#1f2937",
                padding: "14px 18px",
                borderRadius: "12px",
                boxShadow: "0 6px 25px rgba(0,0,0,0.12)",
                borderLeft: "4px solid #2d998c",
                width: "340px",
                opacity: t.visible ? 1 : 0,
                transition: "opacity 0.2s ease",
              }}
            >
              <strong style={{ display: "block", marginBottom: "5px" }}>
                {notification.title || "New Notification"}
              </strong>

              <span style={{ fontSize: "13px", color: "#64748b" }}>
                {notification.message}
              </span>
            </div>
          ),
          { duration: 5000 },
        );
      };

      socket.on("notification:new", handleNewNotification);

      return () => {
        isMounted = false;
        socket.off("notification:new", handleNewNotification);
        disconnectNotificationSocket();
      };
    }

    return () => {
      isMounted = false;
    };
  }, []);

  // Mark one notification as read.
  async function handleMarkAsRead(notification: Notification) {
    if (notification.isRead) return;

    try {
      await apiRequest(`/notifications/${notification.id}/read`, {
        method: "PATCH",
      });

      setNotifications((previous) =>
        previous.map((item) =>
          item.id === notification.id
            ? { ...item, isRead: true }
            : item,
        ),
      );

      setUnreadCount((previous) => Math.max(0, previous - 1));
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not update notification.",
      );
    }
  }

  // Mark all notifications as read.
  async function handleMarkAllAsRead() {
    if (unreadCount === 0 || markingAllRead) return;

    setMarkingAllRead(true);
    try {
      await apiRequest("/notifications/read-all", {
        method: "PATCH",
      });

      setNotifications((previous) =>
        previous.map((item) => ({
          ...item,
          isRead: true,
        })),
      );

      setUnreadCount(0);
      toast.success("All notifications marked as read.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not update notifications.",
      );
    } finally {
      setMarkingAllRead(false);
    }
  }

  return (
    <div className="admin-notification-wrapper">
      <button
        type="button"
        className="admin-notification-button"
        aria-label="Notifications"
        aria-expanded={notificationOpen}
        onClick={() =>
          setNotificationOpen((previous) => !previous)
        }
      >
        <Bell size={21} />

        {unreadCount > 0 && (
          <span className="admin-notification-badge">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {notificationOpen && (
        <div className="admin-notification-dropdown">
          <div className="admin-notification-header">
            <div>
              <h3>Notifications</h3>

              <p>
                {unreadCount === 0
                  ? "You're all caught up"
                  : `${unreadCount} unread notification${
                      unreadCount === 1 ? "" : "s"
                    }`}
              </p>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                className="admin-mark-all-button"
                onClick={handleMarkAllAsRead}
                disabled={markingAllRead}
                aria-busy={markingAllRead}
              >
                <CheckCheck size={15} />
                {markingAllRead ? "Marking…" : "Mark all read"}
              </button>
            )}
          </div>

          <div
            className="admin-notification-list"
            style={{
              maxHeight: "400px",
              overflowY: "auto",
            }}
            onScroll={(event) => {
              const element = event.currentTarget;

              const distanceFromBottom =
                element.scrollHeight -
                element.scrollTop -
                element.clientHeight;

              if (distanceFromBottom < 60) {
                void loadMoreNotifications();
              }
            }}
          >
            {notificationLoading ? (
              <div className="admin-notification-empty">
                Loading notifications...
              </div>
            ) : notifications.length === 0 ? (
              <div className="admin-notification-empty">
                <Bell size={25} />
                <strong>No notifications yet</strong>
                <span>
                  New system updates will appear here.
                </span>
              </div>
            ) : (
              <>
                {notifications.map((notification) => (
                  <div
                    key={notification.id}
                    className={`admin-notification-item ${
                      notification.isRead
                        ? ""
                        : "admin-notification-unread"
                    }`}
                  >
                    <div className="admin-notification-item-icon">
                      <FileText size={18} />
                    </div>

                    <div className="admin-notification-item-content">
                      <strong>{notification.title}</strong>
                      <p>{notification.message}</p>
                      <span>
                        {formatNotificationDate(
                          notification.createdAt,
                        )}
                      </span>
                    </div>

                    {!notification.isRead && (
                      <button
                        type="button"
                        className="admin-notification-read-button"
                        aria-label="Mark notification as read"
                        title="Mark as read"
                        onClick={() =>
                          handleMarkAsRead(notification)
                        }
                      >
                        <Check size={16} />
                      </button>
                    )}
                  </div>
                ))}

                {loadingMore && (
                  <div className="admin-notification-empty">
                    Loading more notifications...
                  </div>
                )}

                {!hasMore && (
                  <div className="admin-notification-empty">
                    You&apos;re all caught up.
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
