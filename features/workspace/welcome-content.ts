import type { AppRole } from "@/lib/counseling/domain";

export type WelcomeRole = Extract<AppRole, "super_admin" | "admin" | "author" | "campus_lead" | "coach" | "counselor" | "couple">;

const content: Record<WelcomeRole, { title: string; intro: string; nextSteps: string[] }> = {
  super_admin: { title: "Welcome to Resonate", intro: "Thank you for helping steward a ministry where couples and teams can grow together.", nextSteps: ["Review ministry activity and campus health.", "Use View As only when you need to understand a member’s workspace."] },
  admin: { title: "Welcome to Resonate", intro: "Thank you for supporting the people and teams who serve couples.", nextSteps: ["Review intake requests and ministry attention items.", "Keep invitations and team records up to date."] },
  author: { title: "Welcome to your Author workspace", intro: "Thank you for creating clear, thoughtful resources for the Resonate community.", nextSteps: ["Visit the Resource Library to review ministry materials.", "Use your workspace to prepare content for teams and couples."] },
  campus_lead: { title: "Welcome to your campus workspace", intro: "Your care and coordination help local teams support couples well.", nextSteps: ["Review your campus overview and team availability.", "Open assigned cases to follow progress and upcoming needs."] },
  coach: { title: "Welcome to your Coach workspace", intro: "Your encouragement and leadership help counseling teams serve couples with care.", nextSteps: ["Review assigned cases and current Sessions.", "Keep your availability current for new Couple assignments."] },
  counselor: { title: "Welcome to your Counselor workspace", intro: "Your attentive presence helps couples build understanding and lasting connection.", nextSteps: ["Review your assigned cases and current Sessions.", "Open a case to prepare for meetings and follow progress."] },
  couple: { title: "Welcome to Resonate", intro: "We’re glad you’re here. Your counseling journey is a place to listen, learn, and grow together.", nextSteps: ["Check your current Session and next meeting.", "Explore Session Material and complete Homework when it is available."] },
};

export function welcomeContent(role: WelcomeRole) { return content[role]; }
