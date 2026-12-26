import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Share2, Copy, Check, ExternalLink, Globe, Sparkles } from 'lucide-react';

interface ShareAuctionDialogProps {
  auctionId: string;
  auctionName: string;
  shareToken?: string | null;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  variant?: 'default' | 'outline' | 'secondary' | 'ghost';
  size?: 'default' | 'sm' | 'lg' | 'icon';
}

export function ShareAuctionDialog({
  auctionId,
  auctionName,
  shareToken: initialToken,
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
  className,
  variant = 'outline',
  size = 'sm',
}: ShareAuctionDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [token, setToken] = useState<string | null>(initialToken || null);
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;

  const handleOpenChange = async (openState: boolean) => {
    if (isControlled) {
      setControlledOpen?.(openState);
    } else {
      setInternalOpen(openState);
    }

    if (openState && (!token || token.length === 0)) {
      await fetchShareToken();
    }
  };

  const fetchShareToken = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/auction/${auctionId}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.shareToken) {
          setToken(data.shareToken);
        }
      } else {
        // Fallback to auctionId if share token endpoint fails
        setToken(auctionId);
      }
    } catch {
      setToken(auctionId);
    } finally {
      setLoading(false);
    }
  };

  const shareIdentifier = token || auctionId;
  const baseUrl = window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, "");
  const shareUrl = `${baseUrl}/share/${shareIdentifier}`;

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast({
        title: "Link Copied!",
        description: "Public live auction link copied to clipboard.",
      });
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast({
        title: "Failed to copy",
        description: "Please manually copy the link from the input box.",
        variant: "destructive",
      });
    }
  };

  return (
    <>
      {trigger ? (
        <span onClick={() => handleOpenChange(true)} className="inline-flex cursor-pointer">
          {trigger}
        </span>
      ) : (
        <Button
          variant={variant}
          size={size}
          onClick={(e) => {
            e.stopPropagation();
            handleOpenChange(true);
          }}
          className={className}
        >
          <Share2 className="w-4 h-4 mr-1.5" />
          Share Link
        </Button>
      )}

      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        <DialogContent className="max-w-md bg-card/95 backdrop-blur-xl border border-white/10 shadow-2xl">
          <DialogHeader className="text-left space-y-2">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-primary/20 text-primary">
                <Globe className="w-5 h-5" />
              </div>
              <DialogTitle className="text-xl font-display text-white">
                Share Live Auction
              </DialogTitle>
            </div>
            <DialogDescription className="text-sm text-muted-foreground">
              Anyone with this link can watch live bidding, view teams, sold players, and unsold players in real time without creating an account.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="p-3 bg-white/5 border border-white/10 rounded-xl space-y-1">
              <div className="text-xs uppercase tracking-wider text-muted-foreground font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                Auction Title
              </div>
              <p className="text-sm font-semibold text-white truncate">{auctionName}</p>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Public Live Link
              </label>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={loading ? "Generating public link..." : shareUrl}
                  className="bg-black/40 border-white/10 font-mono text-xs text-white selection:bg-primary selection:text-black"
                  onClick={(e) => (e.target as HTMLInputElement).select()}
                />
                <Button
                  onClick={copyToClipboard}
                  disabled={loading}
                  className="shrink-0 bg-primary text-black font-semibold hover:bg-primary/90"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 mr-1 text-green-900" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 mr-1" /> Copy
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <span className="text-xs text-muted-foreground">
                Public view with live real-time sync
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-primary hover:text-primary hover:bg-primary/10 gap-1"
                onClick={() => window.open(shareUrl, '_blank')}
              >
                Open in new tab <ExternalLink className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
