import { describe, expect, it } from "vitest";
import { createTranslator } from "../src/translate";

type T = (key: string) => string;
const enT = createTranslator("en") as unknown as T;
const viT = createTranslator("vi") as unknown as T;

// TOKI-147 R13: the texts of the rail and of the Settings dialog, in both languages.
describe("the rail's texts (TOKI-147 R1, R4)", () => {
  it.each([
    ["nav.dms", "DMs", "Tin riêng"],
    ["nav.tasks", "Tasks", "Công việc"],
    ["nav.calendar", "Calendar", "Lịch"],
    ["nav.newMessage", "New message", "Tin nhắn mới"],
    ["nav.toLight", "Switch to light", "Chuyển sang sáng"],
    ["nav.toDark", "Switch to dark", "Chuyển sang tối"],
  ])("%s", (key, english, vietnamese) => {
    expect(enT(key)).toBe(english);
    expect(viT(key)).toBe(vietnamese);
  });
});

describe("the Settings dialog's texts (TOKI-147 R7, R8)", () => {
  it.each([
    ["settings.title", "Settings", "Cài đặt"],
    ["settings.partsLabel", "Settings sections", "Các mục cài đặt"],
    ["settings.part.profile", "Profile & status", "Hồ sơ và trạng thái"],
    ["settings.part.notifications", "Notifications", "Thông báo"],
    ["settings.part.availability", "Availability", "Lịch rảnh"],
    ["settings.part.vips", "VIPs", "VIP"],
    ["settings.part.sidebar", "Sidebar", "Thanh bên"],
    ["settings.part.appearance", "Appearance", "Giao diện"],
    ["settings.part.media", "Messages & media", "Tin nhắn và phương tiện"],
    ["settings.part.language", "Language & region", "Ngôn ngữ và khu vực"],
    ["settings.part.accessibility", "Accessibility", "Trợ năng"],
    ["settings.part.markRead", "Mark as read", "Đánh dấu đã đọc"],
    ["settings.part.search", "Search", "Tìm kiếm"],
    ["settings.part.audioVideo", "Audio & video", "Âm thanh và video"],
    ["settings.part.advanced", "Advanced", "Nâng cao"],
    ["settings.profile.title", "Profile", "Hồ sơ"],
    ["settings.profile.upload", "Upload photo", "Tải ảnh lên"],
    ["settings.profile.displayName", "Display name", "Tên hiển thị"],
    ["settings.profile.fullName", "Full name", "Họ và tên"],
    ["settings.profile.jobTitle", "Title", "Chức danh"],
    ["settings.profile.pronouns", "Pronouns", "Đại từ nhân xưng"],
    ["settings.profile.phone", "Phone", "Điện thoại"],
    ["settings.profile.timeZone", "Time zone", "Múi giờ"],
    ["settings.profile.save", "Save", "Lưu"],
  ])("%s", (key, english, vietnamese) => {
    expect(enT(key)).toBe(english);
    expect(viT(key)).toBe(vietnamese);
  });
});
