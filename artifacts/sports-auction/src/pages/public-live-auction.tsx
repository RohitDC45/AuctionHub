import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRoute, Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { useSocket, ActivePlayer, HighestBidder } from '@/hooks/use-socket';
import { formatCurrency, resolveImageUrl, cn } from '@/lib/utils';
import { ShareAuctionDialog } from '@/components/share-auction-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Gavel, Trophy, Users, Shield, Search, Filter, Radio,
  Sparkles, CheckCircle2, UserX, Clock, ArrowRight,
  TrendingUp, Award, Layers, ChevronDown, ChevronUp, AlertCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface PublicTeam {
  id: string;
  name: string;
  logo?: string | null;
  purseAmount: number;
  remainingPurse: number;
  playersBought: number;
  auctionId: string;
  ownerEmail?: string | null;
}

interface PublicPlayer {
  id: string;
  name: string;
  role: string;
  basePrice: number;
  age?: number | null;
  city?: string | null;
  photoUrl?: string | null;
  auctionId: string;
  teamId?: string | null;
  soldPrice?: number | null;
  status: string; // 'available' | 'inBidding' | 'sold' | 'unsold'
}

interface PublicAuctionData {
  id: string;
  name: string;
  description?: string | null;
  logo?: string | null;
  shareToken?: string | null;
  auctionStatus: string;
  auctionDate?: string | null;
  pointsPerTeam?: number | null;
  playersPerTeam?: number | null;
  minimumBid?: number | null;
  bidIncreaseBy?: number | null;
  teams: PublicTeam[];
  players: PublicPlayer[];
}

export default function PublicLiveAuctionPage() {
  const [, shareParams] = useRoute('/share/:token');
  const [, sharedParams] = useRoute('/shared/:token');
  const token = shareParams?.token || sharedParams?.token;

  const [activeTab, setActiveTab] = useState<'bidding' | 'teams' | 'sold' | 'unsold'>('bidding');
  const [soldPlayerSearch, setSoldPlayerSearch] = useState('');
  const [soldTeamFilter, setSoldTeamFilter] = useState('all');
  const [unsoldPlayerSearch, setUnsoldPlayerSearch] = useState('');
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);
  const [soldFlash, setSoldFlash] = useState<{ player: string; team: string; amount: number } | null>(null);

  // Fetch public auction data
  const { data, isLoading, error, refetch } = useQuery<PublicAuctionData>({
    queryKey: ['public-auction', token],
    queryFn: async () => {
      if (!token) throw new Error("Share link missing");
      const res = await fetch(`/api/public/auction/${encodeURIComponent(token)}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || "Auction not found or share link is invalid");
      }
      return res.json();
    },
    enabled: !!token,
    refetchInterval: 10000, // Background refresh every 10s as safety net
  });

  const auctionId = data?.id;

  // Real-time socket connection
  const socket = useSocket(auctionId);
  const {
    isConnected,
    activePlayer,
    currentBid,
    highestBidder,
    bidHistory,
    lastSold,
    noMorePlayers,
  } = socket;

  // Listen for socket sold updates to trigger visual celebration & refetch data
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (lastSold) {
      setSoldFlash({
        player: lastSold.player?.name || 'Player',
        team: lastSold.teamName,
        amount: lastSold.amount,
      });
      refetch();
      timer = setTimeout(() => setSoldFlash(null), 4000);
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [lastSold, refetch]);

  // When active player changes, refetch team budgets
  useEffect(() => {
    if (activePlayer) {
      refetch();
    }
  }, [activePlayer?.id, refetch]);

  const teams = data?.teams || [];
  const players = data?.players || [];

  // Team mapping for quick name/logo lookups
  const teamMap = useMemo(() => {
    const map = new Map<string, PublicTeam>();
    teams.forEach(t => map.set(t.id, t));
    return map;
  }, [teams]);

  // Filter sold players
  const soldPlayers = useMemo(() => {
    return players.filter(p => {
      if (p.status !== 'sold') return false;
      const matchesName = p.name.toLowerCase().includes(soldPlayerSearch.toLowerCase());
      const matchesTeam = soldTeamFilter === 'all' || p.teamId === soldTeamFilter;
      return matchesName && matchesTeam;
    });
  }, [players, soldPlayerSearch, soldTeamFilter]);

  // Filter unsold players (ONLY name filter as requested)
  const unsoldPlayers = useMemo(() => {
    return players.filter(p => {
      if (p.status !== 'unsold' && p.status !== 'available') return false;
      return p.name.toLowerCase().includes(unsoldPlayerSearch.toLowerCase());
    });
  }, [players, unsoldPlayerSearch]);

  const allSoldTotal = useMemo(() => {
    return players
      .filter(p => p.status === 'sold')
      .reduce((sum, p) => sum + (p.soldPrice || 0), 0);
  }, [players]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center text-center p-4">
        <div className="relative w-16 h-16 mb-4">
          <div className="absolute inset-0 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
          <Gavel className="w-8 h-8 text-primary absolute inset-0 m-auto" />
        </div>
        <h2 className="text-2xl font-display text-white">Loading Live Auction...</h2>
        <p className="text-muted-foreground text-sm mt-1">Connecting to live broadcast stream</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center text-center p-6">
        <div className="bg-red-500/10 border border-red-500/20 p-6 rounded-2xl max-w-md w-full">
          <AlertCircle className="w-12 h-12 text-destructive mx-auto mb-3" />
          <h2 className="text-2xl font-display text-white mb-2">Invalid or Expired Link</h2>
          <p className="text-muted-foreground text-sm mb-6">
            {(error as any)?.message || "This auction sharing link does not exist or has expired."}
          </p>
          <Link href="/login">
            <Button className="bg-primary text-black font-semibold">
              Go to Login
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* SOLD Celebration Banner */}
      <AnimatePresence>
        {soldFlash && (
          <motion.div
            initial={{ opacity: 0, y: -50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -30, scale: 0.95 }}
            className="fixed top-20 inset-x-4 max-w-xl mx-auto z-50 pointer-events-none"
          >
            <div className="bg-gradient-to-r from-emerald-600 via-primary to-amber-500 p-[2px] rounded-2xl shadow-[0_0_40px_rgba(16,185,129,0.5)]">
              <div className="bg-card/95 backdrop-blur-xl p-5 rounded-2xl flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                    <Trophy className="w-6 h-6 animate-bounce" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold tracking-widest text-emerald-400 uppercase">
                      Player Sold!
                    </span>
                    <h3 className="text-lg font-display text-white font-bold leading-tight">
                      {soldFlash.player}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Acquired by <span className="text-white font-semibold">{soldFlash.team}</span>
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xs text-muted-foreground uppercase">Final Bid</span>
                  <p className="text-xl font-display font-bold text-primary">
                    {formatCurrency(soldFlash.amount)}
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Broadcast Bar */}
      <header className="sticky top-0 z-40 bg-card/90 backdrop-blur-md border-b border-white/10 px-4 md:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          {/* Logo & Auction Title */}
          <div className="flex items-center gap-3 min-w-0">
            {data.logo ? (
              <img
                src={resolveImageUrl(data.logo)}
                alt={data.name}
                className="w-10 h-10 rounded-xl object-cover border border-white/20 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-primary/20 border border-primary/40 flex items-center justify-center text-primary shrink-0">
                <Gavel className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-lg md:text-xl font-display text-white font-bold truncate m-0">
                  {data.name}
                </h1>
                <Badge
                  variant={
                    data.auctionStatus === 'active' ? 'success' :
                    data.auctionStatus === 'completed' ? 'secondary' : 'default'
                  }
                  className="shrink-0 text-[10px] uppercase font-bold"
                >
                  {data.auctionStatus === 'active' ? 'LIVE' : data.auctionStatus}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground truncate hidden sm:block">
                Public Live Broadcast & Spectator Room
              </p>
            </div>
          </div>

          {/* Right controls: Live indicator & Share Link */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-white/5 border border-white/10 rounded-full text-xs font-medium">
              <span className={cn(
                "w-2 h-2 rounded-full",
                isConnected ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
              )} />
              <span className="text-muted-foreground">
                {isConnected ? "Real-time Connected" : "Connecting..."}
              </span>
            </div>

            <ShareAuctionDialog
              auctionId={data.id}
              auctionName={data.name}
              shareToken={token}
              variant="default"
              size="sm"
              className="bg-primary text-black font-semibold hover:bg-primary/90 shadow-[0_0_15px_rgba(252,195,11,0.3)]"
            />
          </div>
        </div>
      </header>

      {/* Main Broadcast Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-8 space-y-6">

        {/* Live Bidding Hero Section */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-card via-card/95 to-black border border-white/10 shadow-2xl p-6 md:p-8">
          <div className="absolute top-0 right-0 w-96 h-96 bg-primary/10 rounded-full blur-3xl pointer-events-none" />

          <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-6">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
              </span>
              <h2 className="text-lg font-display tracking-widest text-white uppercase m-0">
                Live Bidding Stage
              </h2>
            </div>

            {data.auctionDate && (
              <span className="text-xs text-muted-foreground hidden sm:block">
                Scheduled: {new Date(data.auctionDate).toLocaleDateString()}
              </span>
            )}
          </div>

          {activePlayer ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              {/* Player Card */}
              <div className="lg:col-span-5 flex flex-col sm:flex-row items-center gap-6 bg-white/5 p-6 rounded-2xl border border-white/10">
                <div className="relative w-36 h-36 sm:w-44 sm:h-44 rounded-2xl overflow-hidden bg-black/50 border border-white/10 shrink-0 shadow-lg">
                  {activePlayer.photoUrl ? (
                    <img
                      src={resolveImageUrl(activePlayer.photoUrl)}
                      alt={activePlayer.name}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-muted-foreground bg-white/5">
                      <Users className="w-14 h-14 opacity-30" />
                    </div>
                  )}
                  <Badge className="absolute top-2 left-2 bg-black/80 backdrop-blur-md text-primary text-[10px] font-bold border-white/10 uppercase">
                    {activePlayer.role}
                  </Badge>
                </div>

                <div className="space-y-2 text-center sm:text-left flex-1 min-w-0">
                  <span className="text-[11px] font-bold tracking-wider text-primary uppercase">
                    Currently On Stage
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-display text-white font-bold truncate">
                    {activePlayer.name}
                  </h3>
                  <div className="flex flex-wrap gap-2 text-xs text-muted-foreground justify-center sm:justify-start">
                    {activePlayer.city && (
                      <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                        📍 {activePlayer.city}
                      </span>
                    )}
                    {activePlayer.age && (
                      <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                        🎂 {activePlayer.age} yrs
                      </span>
                    )}
                  </div>
                  <div className="pt-2">
                    <span className="text-xs text-muted-foreground uppercase">Base Price</span>
                    <p className="text-lg font-display text-white font-semibold">
                      {formatCurrency(activePlayer.basePrice)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Bidding Status & Highest Bidder */}
              <div className="lg:col-span-4 flex flex-col justify-center items-center lg:items-start text-center lg:text-left space-y-4 bg-primary/5 p-6 rounded-2xl border border-primary/20">
                <span className="text-xs uppercase font-bold tracking-widest text-primary">
                  Current Highest Bid
                </span>
                <div className="text-4xl sm:text-5xl font-display font-extrabold text-primary tracking-tight">
                  {formatCurrency(currentBid || activePlayer.basePrice)}
                </div>

                {highestBidder ? (
                  <div className="flex items-center gap-3 bg-white/5 px-4 py-2.5 rounded-xl border border-white/10 w-full justify-center lg:justify-start">
                    <Trophy className="w-5 h-5 text-primary shrink-0" />
                    <div className="truncate">
                      <p className="text-xs text-muted-foreground uppercase font-semibold">Leader</p>
                      <p className="text-sm font-bold text-white truncate">{highestBidder.teamName}</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Awaiting opening bid at base price
                  </p>
                )}
              </div>

              {/* Recent Bids Feed */}
              <div className="lg:col-span-3 bg-black/40 p-5 rounded-2xl border border-white/10 h-full flex flex-col">
                <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-primary" /> Live Bid Stream
                </span>
                <div className="space-y-2 overflow-y-auto max-h-44 pr-1">
                  {bidHistory.length === 0 ? (
                    <div className="text-center py-6 text-xs text-muted-foreground">
                      No bids submitted yet for this player
                    </div>
                  ) : (
                    bidHistory.slice(-5).reverse().map((bid, i) => (
                      <div
                        key={i}
                        className={cn(
                          "flex justify-between items-center text-xs p-2 rounded-lg border",
                          i === 0
                            ? "bg-primary/20 border-primary/40 text-white font-semibold"
                            : "bg-white/5 border-white/5 text-muted-foreground"
                        )}
                      >
                        <span className="truncate max-w-[120px]">{bid.teamName}</span>
                        <span className="font-mono text-primary font-bold">
                          {formatCurrency(bid.amount)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-12 px-4 space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto text-primary">
                <Radio className="w-8 h-8 animate-pulse text-primary" />
              </div>
              <h3 className="text-2xl font-display text-white">
                {noMorePlayers
                  ? "All Players Auctioned!"
                  : data.auctionStatus === 'active'
                  ? "Waiting for Next Player..."
                  : data.auctionStatus === 'completed'
                  ? "Auction Completed"
                  : "Auction Has Not Started Yet"}
              </h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                {noMorePlayers
                  ? "The bidding stage has concluded. Explore the final team rosters and player records below."
                  : data.auctionStatus === 'active'
                  ? "The auctioneer will call the next player to the bidding block shortly. Updates stream automatically in real time."
                  : "Live bids and auction events will appear here in real time once the auctioneer starts the session."}
              </p>
            </div>
          )}

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-8 pt-6 border-t border-white/10 text-center">
            <div className="p-3 bg-white/5 rounded-xl border border-white/5">
              <span className="text-[11px] text-muted-foreground uppercase font-semibold block">Total Teams</span>
              <span className="text-xl font-display font-bold text-white">{teams.length}</span>
            </div>
            <div className="p-3 bg-white/5 rounded-xl border border-white/5">
              <span className="text-[11px] text-muted-foreground uppercase font-semibold block">Sold Players</span>
              <span className="text-xl font-display font-bold text-emerald-400">
                {players.filter(p => p.status === 'sold').length}
              </span>
            </div>
            <div className="p-3 bg-white/5 rounded-xl border border-white/5">
              <span className="text-[11px] text-muted-foreground uppercase font-semibold block">Unsold Players</span>
              <span className="text-xl font-display font-bold text-amber-400">
                {players.filter(p => p.status === 'unsold').length}
              </span>
            </div>
            <div className="p-3 bg-white/5 rounded-xl border border-white/5">
              <span className="text-[11px] text-muted-foreground uppercase font-semibold block">Total Spent</span>
              <span className="text-xl font-display font-bold text-primary">
                {formatCurrency(allSoldTotal)}
              </span>
            </div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <div className="flex border-b border-white/10 gap-2 sm:gap-6 overflow-x-auto pb-1">
          {[
            { id: 'bidding', label: 'Overview', icon: Layers },
            { id: 'teams', label: `Teams (${teams.length})`, icon: Shield },
            { id: 'sold', label: `Sold Players (${players.filter(p => p.status === 'sold').length})`, icon: CheckCircle2 },
            { id: 'unsold', label: `Unsold Players (${players.filter(p => p.status === 'unsold').length})`, icon: UserX },
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={cn(
                  "flex items-center gap-2 pb-3 px-3 text-sm font-display tracking-wider uppercase transition-colors relative whitespace-nowrap",
                  isActive ? "text-primary" : "text-muted-foreground hover:text-white"
                )}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
                {isActive && (
                  <motion.div
                    layoutId="activeTabIndicator"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary shadow-[0_0_12px_rgba(252,195,11,0.6)]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Overview */}
        {activeTab === 'bidding' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-fade-in">
            <Card className="bg-card/70 border-white/10 md:col-span-2">
              <CardHeader>
                <CardTitle className="text-xl font-display text-white">About the Tournament</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {data.description || "Welcome to the live auction broadcast. All spectator tables, team rosters, and real-time player bids are synced continuously."}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2">
                  <div className="p-3 bg-white/5 rounded-xl border border-white/5">
                    <span className="text-xs text-muted-foreground uppercase">Purse Per Team</span>
                    <p className="text-base font-semibold text-white mt-1">
                      {data.pointsPerTeam ? formatCurrency(data.pointsPerTeam) : 'N/A'}
                    </p>
                  </div>
                  <div className="p-3 bg-white/5 rounded-xl border border-white/5">
                    <span className="text-xs text-muted-foreground uppercase">Squad Limit</span>
                    <p className="text-base font-semibold text-white mt-1">
                      {data.playersPerTeam ? `${data.playersPerTeam} players` : 'Flexible'}
                    </p>
                  </div>
                  <div className="p-3 bg-white/5 rounded-xl border border-white/5">
                    <span className="text-xs text-muted-foreground uppercase">Min Bid / Increment</span>
                    <p className="text-base font-semibold text-white mt-1">
                      {data.minimumBid ? formatCurrency(data.minimumBid) : '0'} / +{data.bidIncreaseBy ? formatCurrency(data.bidIncreaseBy) : '100'}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card/70 border-white/10">
              <CardHeader>
                <CardTitle className="text-xl font-display text-white">Share This Auction</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs text-muted-foreground">
                  Invite friends, team members, or audience members to view the live bids and stats in real time.
                </p>
                <ShareAuctionDialog
                  auctionId={data.id}
                  auctionName={data.name}
                  shareToken={token}
                  className="w-full bg-primary text-black font-semibold hover:bg-primary/90"
                />
              </CardContent>
            </Card>
          </div>
        )}

        {/* Tab 2: Teams */}
        {activeTab === 'teams' && (
          <div className="space-y-6 animate-fade-in">
            {teams.length === 0 ? (
              <div className="text-center py-16 border border-dashed border-white/10 rounded-2xl">
                <Shield className="w-12 h-12 text-muted-foreground mx-auto mb-2 opacity-50" />
                <h3 className="text-lg font-display text-white">No Teams Registered</h3>
                <p className="text-xs text-muted-foreground mt-1">Teams will appear here once registered.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {teams.map(team => {
                  const teamBoughtPlayers = players.filter(p => p.teamId === team.id && p.status === 'sold');
                  const isExpanded = expandedTeamId === team.id;
                  const spentPurse = team.purseAmount - team.remainingPurse;
                  const spentPct = team.purseAmount > 0 ? Math.min(100, (spentPurse / team.purseAmount) * 100) : 0;

                  return (
                    <Card
                      key={team.id}
                      className="bg-card/80 border-white/10 hover:border-primary/40 transition-all duration-200 overflow-hidden"
                    >
                      <CardHeader className="pb-3">
                        <div className="flex items-center gap-3">
                          {team.logo ? (
                            <img
                              src={resolveImageUrl(team.logo)}
                              alt={team.name}
                              className="w-12 h-12 rounded-xl object-cover border border-white/20 shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-primary font-display font-bold text-lg shrink-0">
                              {team.name.charAt(0)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <h3 className="text-lg font-display text-white font-bold truncate">
                              {team.name}
                            </h3>
                            <p className="text-xs text-muted-foreground truncate">
                              {teamBoughtPlayers.length} / {data.playersPerTeam || '∞'} Players Acquired
                            </p>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-4 pt-1">
                        {/* Purse Progress Bar */}
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">Remaining Budget</span>
                            <span className="font-mono font-bold text-primary">
                              {formatCurrency(team.remainingPurse)}
                            </span>
                          </div>
                          <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-primary h-full rounded-full transition-all duration-300"
                              style={{ width: `${100 - spentPct}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-[10px] text-muted-foreground pt-0.5">
                            <span>Spent: {formatCurrency(spentPurse)}</span>
                            <span>Total: {formatCurrency(team.purseAmount)}</span>
                          </div>
                        </div>

                        {/* Toggle Roster */}
                        <div className="pt-2 border-t border-white/5">
                          <button
                            onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}
                            className="w-full flex items-center justify-between text-xs font-semibold text-primary hover:text-primary/80 transition-colors py-1"
                          >
                            <span>View Acquired Squad ({teamBoughtPlayers.length})</span>
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>

                          {isExpanded && (
                            <div className="mt-3 space-y-2 pt-2 border-t border-white/10 max-h-56 overflow-y-auto pr-1">
                              {teamBoughtPlayers.length === 0 ? (
                                <p className="text-xs text-muted-foreground text-center py-3 italic">
                                  No players acquired yet.
                                </p>
                              ) : (
                                teamBoughtPlayers.map(p => (
                                  <div
                                    key={p.id}
                                    className="flex items-center justify-between text-xs p-2 rounded-lg bg-white/5 border border-white/5"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      {p.photoUrl ? (
                                        <img
                                          src={resolveImageUrl(p.photoUrl)}
                                          alt=""
                                          className="w-6 h-6 rounded-full object-cover shrink-0"
                                        />
                                      ) : (
                                        <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-[10px] shrink-0">
                                          {p.name.charAt(0)}
                                        </div>
                                      )}
                                      <div className="truncate">
                                        <p className="font-semibold text-white truncate">{p.name}</p>
                                        <span className="text-[10px] text-muted-foreground">{p.role}</span>
                                      </div>
                                    </div>
                                    <span className="font-mono text-primary font-bold shrink-0">
                                      {formatCurrency(p.soldPrice || p.basePrice)}
                                    </span>
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Sold Players (With Player Name search AND Team filter) */}
        {activeTab === 'sold' && (
          <div className="space-y-5 animate-fade-in">
            {/* Filter Controls: Player Name Search & Team Dropdown */}
            <div className="flex flex-col sm:flex-row gap-3 bg-card/60 p-4 rounded-2xl border border-white/10">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Search sold player by name..."
                  value={soldPlayerSearch}
                  onChange={(e) => setSoldPlayerSearch(e.target.value)}
                  className="pl-9 bg-black/40 border-white/10 text-sm text-white"
                />
              </div>

              <div className="relative w-full sm:w-64">
                <select
                  value={soldTeamFilter}
                  onChange={(e) => setSoldTeamFilter(e.target.value)}
                  className="w-full h-10 px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary appearance-none cursor-pointer"
                >
                  <option value="all" className="bg-card text-white">All Teams</option>
                  {teams.map(t => (
                    <option key={t.id} value={t.id} className="bg-card text-white">
                      {t.name}
                    </option>
                  ))}
                </select>
                <Filter className="w-4 h-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Results Counter */}
            <div className="flex justify-between items-center text-xs text-muted-foreground px-1">
              <span>
                Showing {soldPlayers.length} sold player{soldPlayers.length !== 1 ? 's' : ''}
              </span>
              {(soldPlayerSearch || soldTeamFilter !== 'all') && (
                <button
                  onClick={() => {
                    setSoldPlayerSearch('');
                    setSoldTeamFilter('all');
                  }}
                  className="text-primary hover:underline text-xs"
                >
                  Clear Filters
                </button>
              )}
            </div>

            {/* Sold Players Table */}
            {soldPlayers.length === 0 ? (
              <div className="text-center py-16 border border-dashed border-white/10 rounded-2xl bg-white/[0.02]">
                <CheckCircle2 className="w-12 h-12 text-muted-foreground mx-auto mb-2 opacity-40" />
                <h3 className="text-lg font-display text-white">No Sold Players Found</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {soldPlayerSearch || soldTeamFilter !== 'all'
                    ? "Try adjusting your search query or team filter."
                    : "No players have been sold yet."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-white/10 bg-card/60 backdrop-blur-md">
                <table className="w-full text-left text-sm">
                  <thead className="bg-white/5 border-b border-white/10 text-[11px] uppercase font-bold text-muted-foreground">
                    <tr>
                      <th className="py-3.5 px-4">Player</th>
                      <th className="py-3.5 px-4">Role</th>
                      <th className="py-3.5 px-4">Base Price</th>
                      <th className="py-3.5 px-4">Winning Team</th>
                      <th className="py-3.5 px-4 text-right">Sold Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {soldPlayers.map(player => {
                      const buyerTeam = player.teamId ? teamMap.get(player.teamId) : null;
                      return (
                        <tr key={player.id} className="hover:bg-white/[0.03] transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3">
                              {player.photoUrl ? (
                                <img
                                  src={resolveImageUrl(player.photoUrl)}
                                  alt=""
                                  className="w-10 h-10 rounded-xl object-cover object-top border border-white/10 shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-xs font-bold text-white shrink-0">
                                  {player.name.charAt(0)}
                                </div>
                              )}
                              <div>
                                <p className="font-semibold text-white">{player.name}</p>
                                <span className="text-[11px] text-muted-foreground">
                                  {player.city || 'Player'}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <Badge variant="outline" className="border-white/10 text-xs font-medium">
                              {player.role}
                            </Badge>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-muted-foreground">
                            {formatCurrency(player.basePrice)}
                          </td>
                          <td className="py-3.5 px-4">
                            {buyerTeam ? (
                              <div className="flex items-center gap-2">
                                {buyerTeam.logo && (
                                  <img
                                    src={resolveImageUrl(buyerTeam.logo)}
                                    alt=""
                                    className="w-5 h-5 rounded-full object-cover shrink-0"
                                  />
                                )}
                                <span className="font-semibold text-white truncate max-w-[150px]">
                                  {buyerTeam.name}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">N/A</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-primary text-base">
                            {formatCurrency(player.soldPrice || player.basePrice)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Unsold Players (ONLY player name search filter as requested) */}
        {activeTab === 'unsold' && (
          <div className="space-y-5 animate-fade-in">
            {/* Filter Control: ONLY Player Name Search filter */}
            <div className="bg-card/60 p-4 rounded-2xl border border-white/10">
              <div className="relative">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Search unsold player by name..."
                  value={unsoldPlayerSearch}
                  onChange={(e) => setUnsoldPlayerSearch(e.target.value)}
                  className="pl-9 bg-black/40 border-white/10 text-sm text-white"
                />
              </div>
            </div>

            {/* Results Counter */}
            <div className="flex justify-between items-center text-xs text-muted-foreground px-1">
              <span>
                Showing {unsoldPlayers.length} unsold player{unsoldPlayers.length !== 1 ? 's' : ''}
              </span>
              {unsoldPlayerSearch && (
                <button
                  onClick={() => setUnsoldPlayerSearch('')}
                  className="text-primary hover:underline text-xs"
                >
                  Clear Search
                </button>
              )}
            </div>

            {/* Unsold Players Table */}
            {unsoldPlayers.length === 0 ? (
              <div className="text-center py-16 border border-dashed border-white/10 rounded-2xl bg-white/[0.02]">
                <UserX className="w-12 h-12 text-muted-foreground mx-auto mb-2 opacity-40" />
                <h3 className="text-lg font-display text-white">No Unsold Players Found</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {unsoldPlayerSearch
                    ? "No unsold players match your search keyword."
                    : "There are currently no players marked as unsold."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-white/10 bg-card/60 backdrop-blur-md">
                <table className="w-full text-left text-sm">
                  <thead className="bg-white/5 border-b border-white/10 text-[11px] uppercase font-bold text-muted-foreground">
                    <tr>
                      <th className="py-3.5 px-4">Player</th>
                      <th className="py-3.5 px-4">Role</th>
                      <th className="py-3.5 px-4">Base Price</th>
                      <th className="py-3.5 px-4">City / Region</th>
                      <th className="py-3.5 px-4 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {unsoldPlayers.map(player => (
                      <tr key={player.id} className="hover:bg-white/[0.03] transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            {player.photoUrl ? (
                              <img
                                src={resolveImageUrl(player.photoUrl)}
                                alt=""
                                className="w-10 h-10 rounded-xl object-cover object-top border border-white/10 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-xs font-bold text-white shrink-0">
                                {player.name.charAt(0)}
                              </div>
                            )}
                            <div>
                              <p className="font-semibold text-white">{player.name}</p>
                              {player.age && (
                                <span className="text-[11px] text-muted-foreground">
                                  {player.age} yrs old
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <Badge variant="outline" className="border-white/10 text-xs font-medium">
                            {player.role}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-primary font-bold">
                          {formatCurrency(player.basePrice)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-muted-foreground">
                          {player.city || '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <Badge variant="secondary" className="text-[10px] uppercase font-bold">
                            {player.status === 'unsold' ? 'Unsold' : 'Available'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
