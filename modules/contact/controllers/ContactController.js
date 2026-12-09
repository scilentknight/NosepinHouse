import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { rateLimiter, RATE_LIMITS, clientIp } from "@/lib/security/RateLimiter";
import { requireAdmin } from "@/lib/session";

export default class ContactController {
  constructor(contactService) {
    this.contactService = contactService;
  }

  async getMessages(request) {
    try {
      // Inquiries hold customers' names, emails and phone numbers: admin only.
      await requireAdmin();
      const { searchParams } = new URL(request.url);
      const result = await this.contactService.getMessages(searchParams);
      return NextResponse.json({
        success: true,
        data: result.messages,
        pagination: result.pagination,
      });
    } catch (error) {
      return handleApiError(error);
    }
  }

  async createMessage(request) {
    try {
      const contentType = request.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        return NextResponse.json(
          {
            success: false,
            message: "Invalid request format.",
            error: "Invalid request format.",
          },
          { status: 415 }
        );
      }

      const body = await request.json();
      await rateLimiter.enforce(`contact:${clientIp(request)}`, RATE_LIMITS.contact, "Too many messages sent.");
      const message = await this.contactService.createMessage(body);
      return NextResponse.json(
        {
          success: true,
          message: "Thank you! Your message has been sent successfully.",
          data: message,
        },
        { status: 201 }
      );
    } catch (error) {
      if (error instanceof SyntaxError) {
        return NextResponse.json(
          {
            success: false,
            message: "Invalid JSON request.",
            error: "Invalid JSON request.",
          },
          { status: 400 }
        );
      }
      return handleApiError(error);
    }
  }

  async getMessageById(request, { params }) {
    try {
      await requireAdmin();
      const resolvedParams = await params;
      const id = resolvedParams.id;
      const inquiry = await this.contactService.getMessageById(id);
      return NextResponse.json({
        success: true,
        data: inquiry,
      });
    } catch (error) {
      return handleApiError(error);
    }
  }

  async updateStatus(request, { params }) {
    try {
      await requireAdmin();
      const resolvedParams = await params;
      const id = resolvedParams.id;
      const body = await request.json();
      const updated = await this.contactService.updateStatus(id, body?.status);
      return NextResponse.json({
        success: true,
        message: "Inquiry status updated successfully.",
        data: updated,
      });
    } catch (error) {
      return handleApiError(error);
    }
  }

  async deleteMessage(request, { params }) {
    try {
      await requireAdmin();
      const resolvedParams = await params;
      const id = resolvedParams.id;
      await this.contactService.deleteMessage(id);
      return NextResponse.json({
        success: true,
        message: "Inquiry deleted successfully.",
      });
    } catch (error) {
      return handleApiError(error);
    }
  }
}
