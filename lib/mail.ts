import nodemailer from "nodemailer";
import { escapeHtml } from "@/lib/security";

interface SendResetEmailParams {
  to: string;
  fullName: string;
  resetUrl: string;
}

export async function sendPasswordResetEmail({
  to,
  fullName,
  resetUrl,
}: SendResetEmailParams): Promise<{ success: boolean; delivered: boolean }> {
  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || "noreply@textorasms.com";
  const safeName = escapeHtml(fullName);
  const safeUrl = escapeHtml(resetUrl);

  const emailHtml = `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Reset Your Textora CRM Password</title>
  </head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
    <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
      <div style="background-color: #0f172a; padding: 24px 32px; border-bottom: 3px solid #10b981; text-align: center;">
        <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.025em;">
          Textora Engage CRM
        </h1>
        <p style="color: #34d399; margin: 4px 0 0; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;">
          Enterprise Authentication System
        </p>
      </div>
      <div style="padding: 32px;">
        <h2 style="font-size: 18px; font-weight: 700; color: #0f172a; margin: 0 0 16px;">
          Password Reset Request
        </h2>
        <p style="font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 16px;">
          Hello <strong>${safeName}</strong>,
        </p>
        <p style="font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 24px;">
          We received a request to reset your password for your <strong>Textora Engage</strong> console account. Click the button below to choose a new secure password:
        </p>
        <div style="text-align: center; margin: 32px 0;">
          <a href="${safeUrl}" style="display: inline-block; background-color: #059669; color: #ffffff; font-weight: 600; font-size: 14px; padding: 12px 32px; border-radius: 10px; text-decoration: none; box-shadow: 0 2px 4px rgba(5, 150, 105, 0.3);">
            Reset Password
          </a>
        </div>
        <p style="font-size: 13px; color: #64748b; line-height: 1.5; margin: 24px 0 8px;">
          Or copy and paste this link in your browser:
        </p>
        <div style="background-color: #f1f5f9; padding: 10px 14px; border-radius: 8px; word-break: break-all; font-size: 12px; color: #0284c7; font-family: monospace;">
          ${safeUrl}
        </div>
        <div style="margin-top: 28px; padding-top: 20px; border-top: 1px solid #e2e8f0;">
          <p style="font-size: 12px; color: #94a3b8; line-height: 1.5; margin: 0;">
            ⏳ This link is valid for <strong>1 hour</strong>. If you did not request a password reset, you can safely ignore this email. Your account remains completely secure.
          </p>
        </div>
      </div>
      <div style="background-color: #f8fafc; padding: 16px 32px; text-align: center; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8;">
        © Textora Technologies Pvt Ltd · Enterprise Communication & CRM Infrastructure
      </div>
    </div>
  </body>
  </html>
  `;

  // If SMTP is configured, attempt sending live email
  if (host && user && pass) {
    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });

      await transporter.sendMail({
        from: `"Textora Engage" <${from}>`,
        to,
        subject: "Reset Your Textora CRM Password",
        html: emailHtml,
        text: `Hello ${fullName},\n\nReset your Textora CRM password by clicking this link:\n${resetUrl}\n\nThis link is valid for 1 hour. If you didn't request this, ignore this email.`,
      });

      return { success: true, delivered: true };
    } catch (error) {
      console.error("[MAIL ERROR] Failed to send email via SMTP:", error);
      return { success: false, delivered: false };
    }
  }

  if (process.env.NODE_ENV !== "production") {
    console.log(`[MAIL DEV MODE] Password reset requested for: ${to}`);
  }

  return { success: true, delivered: false };
}

interface SendResetRequestParams {
  adminEmail: string;
  adminName: string;
  requesterName: string;
  requesterEmail: string;
  requesterRole: string;
}

export async function sendPasswordResetRequestNotificationEmail({
  adminEmail,
  adminName,
  requesterName,
  requesterEmail,
  requesterRole,
}: SendResetRequestParams): Promise<{ success: boolean; delivered: boolean }> {
  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || "noreply@textorasms.com";

  const roleLabel =
    requesterRole === "sales_manager"
      ? "Level 2 • Sales Manager"
      : requesterRole === "sales_rep"
      ? "Level 1 • Sales Representative"
      : requesterRole;

  const safeAdminName = escapeHtml(adminName);
  const safeRequesterName = escapeHtml(requesterName);
  const safeRequesterEmail = escapeHtml(requesterEmail);
  const safeRoleLabel = escapeHtml(roleLabel);

  if (host && user && pass) {
    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });

      await transporter.sendMail({
        from: `"Textora Engage Security" <${from}>`,
        to: adminEmail,
        subject: `Password Reset Request: ${requesterName} (${roleLabel})`,
        html: `
        <div style="font-family: sans-serif; padding: 20px; background: #f8fafc; color: #1e293b;">
          <div style="max-width: 500px; margin: 0 auto; background: #fff; padding: 24px; border-radius: 12px; border: 1px solid #e2e8f0;">
            <h2 style="color: #0f172a; margin-top: 0;">Password Reset Request</h2>
            <p>Hello <strong>${safeAdminName}</strong>,</p>
            <p><strong>${safeRequesterName}</strong> (${safeRoleLabel}) has requested a password reset for their Textora CRM console account.</p>
            <p>As a Level 3 Super Admin, please sign in to your Textora console, navigate to <strong>Team Management</strong>, and set a new password for this user.</p>
            <div style="background: #f1f5f9; padding: 12px; border-radius: 8px; font-size: 13px;">
              <div><strong>Requester:</strong> ${safeRequesterName}</div>
              <div><strong>Email:</strong> ${safeRequesterEmail}</div>
              <div><strong>Role:</strong> ${safeRoleLabel}</div>
            </div>
          </div>
        </div>
        `,
      });
      return { success: true, delivered: true };
    } catch (err) {
      console.error("[MAIL ERROR] Failed to send admin notification:", err);
      return { success: false, delivered: false };
    }
  }

  return { success: true, delivered: false };
}

interface SendTempPasswordParams {
  to: string;
  fullName: string;
  tempPassword: string;
  loginUrl: string;
}

export async function sendTemporaryPasswordEmail({
  to,
  fullName,
  tempPassword,
  loginUrl,
}: SendTempPasswordParams): Promise<{ success: boolean; delivered: boolean }> {
  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || "noreply@textorasms.com";
  const safeName = escapeHtml(fullName);
  const safeTempPw = escapeHtml(tempPassword);
  const safeLoginUrl = escapeHtml(loginUrl);

  const emailHtml = `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Your Temporary Textora CRM Password</title>
  </head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
    <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
      <div style="background-color: #0f172a; padding: 24px 32px; border-bottom: 3px solid #10b981; text-align: center;">
        <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.025em;">
          Textora Engage CRM
        </h1>
        <p style="color: #34d399; margin: 4px 0 0; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;">
          Enterprise Authentication System
        </p>
      </div>
      <div style="padding: 32px;">
        <h2 style="font-size: 18px; font-weight: 700; color: #0f172a; margin: 0 0 16px;">
          Temporary Login Password
        </h2>
        <p style="font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 16px;">
          Hello <strong>${safeName}</strong>,
        </p>
        <p style="font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 20px;">
          A temporary password has been assigned for your Textora Engage CRM account. Use the temporary password below to sign in:
        </p>

        <div style="background-color: #f0fdf4; border: 2px dashed #10b981; padding: 20px; border-radius: 12px; text-align: center; margin: 24px 0;">
          <span style="font-size: 11px; text-transform: uppercase; font-weight: 700; color: #065f46; display: block; margin-bottom: 8px; letter-spacing: 0.05em;">
            Your Temporary Password
          </span>
          <div style="font-size: 24px; font-weight: 800; color: #047857; letter-spacing: 2px; font-family: Monaco, Menlo, Consolas, monospace; background: #ffffff; display: inline-block; padding: 8px 24px; border-radius: 8px; border: 1px solid #a7f3d0;">
            ${safeTempPw}
          </div>
        </div>

        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; margin: 24px 0;">
          <h4 style="margin: 0 0 8px; font-size: 13px; color: #0f172a; font-weight: 700;">
            Next Steps to Complete Login:
          </h4>
          <ol style="margin: 0; padding-left: 20px; font-size: 13px; color: #475569; line-height: 1.6;">
            <li>Go to the sign-in page at <a href="${safeLoginUrl}" style="color: #059669; font-weight: 600; text-decoration: none;">${safeLoginUrl}</a>.</li>
            <li>Enter your registered email and the temporary password above.</li>
            <li>You will immediately be prompted to create your new permanent password before accessing the console.</li>
          </ol>
        </div>

        <div style="text-align: center; margin: 28px 0 12px;">
          <a href="${safeLoginUrl}" style="display: inline-block; background-color: #059669; color: #ffffff; font-weight: 600; font-size: 14px; padding: 12px 36px; border-radius: 10px; text-decoration: none; box-shadow: 0 2px 4px rgba(5, 150, 105, 0.3);">
            Proceed to Sign In
          </a>
        </div>

        <div style="margin-top: 28px; padding-top: 20px; border-top: 1px solid #e2e8f0;">
          <p style="font-size: 12px; color: #94a3b8; line-height: 1.5; margin: 0;">
            If you did not request this password reset, please contact your systems team immediately.
          </p>
        </div>
      </div>
      <div style="background-color: #f8fafc; padding: 16px 32px; text-align: center; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8;">
        © Textora Technologies Pvt Ltd · Enterprise Communication & CRM Infrastructure
      </div>
    </div>
  </body>
  </html>
  `;

  if (host && user && pass) {
    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });

      await transporter.sendMail({
        from: `"Textora Engage Security" <${from}>`,
        to,
        subject: "Your Temporary Login Password — Textora Engage CRM",
        html: emailHtml,
        text: `Hello ${fullName},\n\nYour temporary password for Textora CRM is: ${tempPassword}\n\nSign in at: ${loginUrl}\nUpon login, you will be prompted to set your new permanent password.`,
      });

      return { success: true, delivered: true };
    } catch (error) {
      console.error("[MAIL ERROR] Failed to send temp password via SMTP:", error);
      return { success: false, delivered: false };
    }
  }

  if (process.env.NODE_ENV !== "production") {
    console.log(`[MAIL DEV MODE] Temporary password generated for: ${to}`);
  }

  return { success: true, delivered: false };
}

interface SendWorkspaceWelcomeParams {
  to: string;
  adminName: string;
  orgName: string;
  tempPassword: string;
  planLabel: string;
  maxUsers: number;
  expiresAt?: string | null;
  loginUrl: string;
}

export async function sendWorkspaceWelcomeEmail({
  to,
  adminName,
  orgName,
  tempPassword,
  planLabel,
  maxUsers,
  expiresAt,
  loginUrl,
}: SendWorkspaceWelcomeParams): Promise<{ success: boolean; delivered: boolean }> {
  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || "noreply@textorasms.com";

  const safeAdmin = escapeHtml(adminName);
  const safeOrg = escapeHtml(orgName);
  const safeEmail = escapeHtml(to);
  const safeTemp = escapeHtml(tempPassword);
  const safePlan = escapeHtml(planLabel);
  const safeUrl = escapeHtml(loginUrl);
  const safeExpiry = expiresAt ? escapeHtml(new Date(expiresAt).toLocaleDateString()) : "No expiry";

  const emailHtml = `
  <!DOCTYPE html>
  <html>
  <head><meta charset="utf-8"><title>Welcome to Textora Engage</title></head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
    <div style="max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden;">
      <div style="background-color: #0f172a; padding: 24px 32px; border-bottom: 3px solid #10b981; text-align: center;">
        <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 700;">Welcome to Textora Engage</h1>
        <p style="color: #34d399; margin: 4px 0 0; font-size: 12px; font-weight: 600; text-transform: uppercase;">Your CRM Workspace Is Ready</p>
      </div>
      <div style="padding: 32px;">
        <p style="font-size: 14px; line-height: 1.6; margin: 0 0 16px;">Hello <strong>${safeAdmin}</strong>,</p>
        <p style="font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 20px;">
          Your dedicated workspace for <strong>${safeOrg}</strong> has been provisioned on <strong>Textora Engage</strong>. Here are your sign-in credentials and plan details:
        </p>
        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-bottom: 24px; font-size: 13px; line-height: 1.8;">
          <div><strong>Workspace:</strong> ${safeOrg}</div>
          <div><strong>Plan:</strong> ${safePlan} (${maxUsers} user seats · Expires: ${safeExpiry})</div>
          <div><strong>Login Email:</strong> ${safeEmail}</div>
          <div><strong>Temporary Password:</strong> <code style="background:#e2e8f0;padding:2px 6px;border-radius:4px;">${safeTemp}</code></div>
        </div>
        <div style="text-align: center; margin: 24px 0;">
          <a href="${safeUrl}" style="display: inline-block; background-color: #059669; color: #ffffff; font-weight: 600; font-size: 14px; padding: 12px 32px; border-radius: 10px; text-decoration: none;">
            Sign In to Your Workspace
          </a>
        </div>
        <p style="font-size: 12px; color: #64748b; line-height: 1.5; margin: 16px 0 0;">
          For security, you will be prompted to set a permanent password on your first sign-in. Once inside, visit <strong>Workspace</strong> to upload your company logo, set your accent color, and customize your WhatsApp pitch template.
        </p>
      </div>
      <div style="background-color: #f8fafc; padding: 16px 32px; text-align: center; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8;">
        © Textora Technologies · Textora Engage CRM
      </div>
    </div>
  </body>
  </html>
  `;

  if (host && user && pass) {
    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });

      await transporter.sendMail({
        from: `"Textora Engage" <${from}>`,
        to,
        subject: `Welcome to Textora Engage — ${orgName} Workspace Ready`,
        html: emailHtml,
        text: `Hello ${adminName},\n\nYour Textora Engage workspace for ${orgName} is ready.\nPlan: ${planLabel} (${maxUsers} seats)\nLogin URL: ${loginUrl}\nEmail: ${to}\nTemporary Password: ${tempPassword}\n\nYou will be asked to set a new password upon first sign-in.`,
      });

      return { success: true, delivered: true };
    } catch (error) {
      console.error("[MAIL ERROR] Failed to send workspace welcome email:", error);
      return { success: false, delivered: false };
    }
  }

  return { success: true, delivered: false };
}


