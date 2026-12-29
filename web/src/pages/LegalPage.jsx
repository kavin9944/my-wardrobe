import React from 'react';
import { Link } from 'react-router-dom';

export function LegalPage({ type = 'privacy' }) {
  const isPrivacy = type === 'privacy';
  return (
    <div className="min-h-screen bg-[#eeecea] text-[#1b2e44] px-6 py-12">
      <div className="mx-auto max-w-[680px]">
        <Link to="/" className="ed-link text-[14px] mb-8 inline-flex">Back to My Wardrobe</Link>
        <h1 className="font-display text-[56px] leading-none mb-6">
          {isPrivacy ? 'Privacy' : 'Terms'}
        </h1>
        {isPrivacy ? (
          <div className="space-y-4 text-[15px] leading-relaxed text-[#4f5d6d]">
            <p>
              My Wardrobe stores your wardrobe items, sizes, notes, and outfits in this server&apos;s SQLite database solely for your household account.
            </p>
            <p>
              Passwords are salted and hashed using scrypt. Bring-your-own AI API keys are encrypted at rest with AES-256-GCM and are never returned to the browser after saving.
            </p>
            <p>
              Private iCal (.ics) calendar links are parsed locally on the server into short dress-code cues (such as &ldquo;Client meeting&rdquo; or &ldquo;Filming today&rdquo;). Raw event titles are never forwarded to third-party AI services.
            </p>
            <p>
              You can export your complete profile data as JSON or permanently delete any profile and its uploaded photos from the You tab at any time.
            </p>
          </div>
        ) : (
          <div className="space-y-4 text-[15px] leading-relaxed text-[#4f5d6d]">
            <p>
              Upload only garment photographs and portraits that you own or have explicit adult consent to use.
            </p>
            <p>
              Optional third-party AI providers (OpenAI, Gemini, OpenRouter, Anthropic) are governed by their own terms and your own API usage limits.
            </p>
            <p>
              Studio try-on previews are visual approximations intended to guide outfit pairing; actual garment fit and drape vary in person.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
