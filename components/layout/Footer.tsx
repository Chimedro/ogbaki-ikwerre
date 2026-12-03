"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import InstallAppButton from "@/components/layout/InstallAppButton";

export default function Footer() {
  const pathname = usePathname();
  if (pathname?.startsWith("/messages")) {
    return null;
  }

  return (
    <footer className="bg-gray-900 text-gray-400 border-t border-gray-800">
      <div className="max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-8">
        <div>
          <h2 className="text-white text-lg font-bold mb-2">Ogbaki-Ikwerre</h2>
          <p className="text-sm leading-relaxed">
            The digital homeland and living cultural archive of the Iwhuruohna
            people. Know your roots. Preserve your history. Come home.
          </p>
          <InstallAppButton />
        </div>

        <div>
          <h3 className="text-white text-sm font-semibold uppercase tracking-wider mb-3">
            Explore Version 1
          </h3>
          <ul className="space-y-2 text-sm">
            <li>
              <Link href="/explore" className="hover:text-white transition-colors">
                Iwhuruohna Knowledge Map
              </Link>
            </li>
            <li>
              <Link href="/roots" className="hover:text-white transition-colors">
                Find My Roots
              </Link>
            </li>
            <li>
              <Link
                href="/roots/my-lineage"
                className="hover:text-white transition-colors"
              >
                My Lineage Road
              </Link>
            </li>
            <li>
              <Link href="/people" className="hover:text-white transition-colors">
                People & Biographies
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-white text-sm font-semibold uppercase tracking-wider mb-3">
            Archive & Community
          </h3>
          <ul className="space-y-2 text-sm">
            <li>
              <Link href="/museum" className="hover:text-white transition-colors">
                Living Museum
              </Link>
            </li>
            <li>
              <Link href="/stories" className="hover:text-white transition-colors">
                Oral Histories & Stories
              </Link>
            </li>
            <li>
              <Link href="/language" className="hover:text-white transition-colors">
                Language House
              </Link>
            </li>
            <li>
              <Link href="/search" className="hover:text-white transition-colors">
                Global Search
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-gray-800 py-4 px-6 text-center text-xs text-gray-500">
        Ogbaki-Ikwerre — Preserving Iwhuruohna Heritage Across Generations
      </div>
    </footer>
  );
}
