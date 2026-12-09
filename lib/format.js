export function formatPrice(amount) {
    return `Rs. ${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
export function formatDate(date) {
    return new Date(date).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}
/** "just now", "5m ago", "3h ago", "2d ago", then a date. `now` is injectable for tests. */
export function timeAgo(date, now = Date.now()) {
    const seconds = Math.max(0, Math.round((now - new Date(date).getTime()) / 1000));
    if (seconds < 45)
        return "just now";
    if (seconds < 3600)
        return `${Math.max(1, Math.floor(seconds / 60))}m ago`;
    if (seconds < 86400)
        return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 7 * 86400)
        return `${Math.floor(seconds / 86400)}d ago`;
    return formatDate(date);
}
