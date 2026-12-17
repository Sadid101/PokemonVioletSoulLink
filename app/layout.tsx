import './globals.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
export const metadata:Metadata={title:'Paldea Soul Link',description:'A shared Pokémon Violet Soul Link Nuzlocke tracker'};
export default function RootLayout({children}:{children:ReactNode}){return <html lang="en"><body>{children}</body></html>}
