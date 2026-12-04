"use client";
import React, { useState, useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import {
  Star,
  Quote,
  CheckCircle,
  PenLine,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  X,
} from "lucide-react";
import { ReviewItem } from "@/lib/reviews-store";

interface ReviewsSectionProps {
  initialReviews?: ReviewItem[];
}

export const ReviewsSection: React.FC<ReviewsSectionProps> = ({ initialReviews = [] }) => {
  const [reviews, setReviews] = useState<ReviewItem[]>(() =>
    initialReviews.filter((r) => r.status === "approved")
  );

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [name, setName] = useState("");
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");

  // Scroll-snap carousel: no autoplay and no per-frame work. Prev/next scroll by one card; the
  // edge states come from an IntersectionObserver on the first/last card, not from scroll events.
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    fetch("/api/reviews?status=approved")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.reviews)) {
          setReviews(data.reviews.filter((r: ReviewItem) => r.status === "approved"));
        }
      })
      .catch(() => {});
  }, []);

  const list = reviews.filter((r) => r.status === "approved");

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.children.length === 0) return;
    const first = scroller.children[0];
    const last = scroller.children[scroller.children.length - 1];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const fullyVisible = entry.intersectionRatio >= 0.95;
          if (entry.target === first) setAtStart(fullyVisible);
          if (entry.target === last) setAtEnd(fullyVisible);
        }
      },
      { root: scroller, threshold: [0, 0.95, 1] }
    );
    observer.observe(first);
    if (last !== first) observer.observe(last);
    return () => observer.disconnect();
  }, [list.length]);

  const scrollByCard = (direction: 1 | -1) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const card = scroller.children[0] as HTMLElement | undefined;
    const step = card ? card.offsetWidth + 24 : scroller.clientWidth * 0.8;
    scroller.scrollBy({ left: direction * step, behavior: reduceMotion ? "auto" : "smooth" });
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !comment.trim()) return;

    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          rating,
          comment: comment.trim(),
        }),
      });
      const data = await res.json();
      if (data.success && data.review) {
        if (!data.pending) setReviews((prev) => [data.review, ...prev]);
        setSuccessMsg(
          data.pending
            ? "Thank you! Your review was submitted for admin moderation."
            : "Thank you! Your review has been published."
        );
        setTimeout(() => {
          setSuccessMsg("");
          setIsModalOpen(false);
          setName("");
          setComment("");
          setRating(5);
        }, 1600);
      } else {
        setErrorMsg(
          typeof data.error === "string" && data.error
            ? data.error
            : "We could not submit your review. Please try again."
        );
      }
    } catch {
      setErrorMsg("We could not submit your review. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="w-full bg-[#FAF8F4] py-14 sm:py-20 border-t border-[#E8E1D3] overflow-hidden relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-8 sm:mb-10">
          <p className="text-[11px] font-bold tracking-[0.2em] text-[#9E7B1B] uppercase mb-2">
            Customer Feedback
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#1E1916] tracking-tight">
            Customer Reviews
          </h2>
          <p className="text-[#66584E] text-xs sm:text-sm mt-2">
            Only genuine, admin-moderated customer feedback appears here.
          </p>
        </div>

        {list.length === 0 ? (
          <div className="max-w-xl mx-auto bg-white rounded-3xl border border-[#E8E1D3] p-8 text-center shadow-subtle">
            <div className="w-12 h-12 rounded-full bg-[#FBF7EA] border border-[#C59B27]/40 text-[#9E7B1B] flex items-center justify-center mx-auto mb-4">
              <Star className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="font-serif text-xl font-bold text-[#1E1916] mb-2">
              Be the First to Share Your Feedback
            </h3>
            <p className="text-xs sm:text-sm text-[#66584E] mb-6">
              Tried our Neem Wood Combs, Wooden Scalp Massager, or Bamboo Hair Comb? Share your
              honest experience with the community.
            </p>
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center gap-2 px-6 py-3 min-h-[44px] rounded-full bg-[#B81D24] hover:bg-[#96141A] text-white text-xs sm:text-sm font-semibold transition-colors duration-fast cursor-pointer"
            >
              <PenLine className="w-4 h-4" />
              <span>Write a Review</span>
            </button>
          </div>
        ) : (
          <>
            <div
              ref={scrollerRef}
              role="region"
              aria-roledescription="carousel"
              aria-label="Customer reviews"
              tabIndex={0}
              className="flex gap-6 overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar py-4 px-1 sm:px-2"
            >
              {list.map((rev, index) => (
                <article
                  key={rev.id}
                  aria-label={`Review ${index + 1} of ${list.length}`}
                  className="w-[min(300px,85vw)] sm:w-[400px] shrink-0 snap-start min-h-[195px] rounded-3xl p-5 sm:p-6 flex flex-col justify-between bg-white text-[#1E1916] border border-[#E8E1D3] shadow-sm transition-colors duration-fast [@media(hover:hover)]:hover:border-[#C59B27]"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <Quote className="w-6 h-6 text-[#E8E1D3]" aria-hidden="true" />
                      <div
                        className="flex text-[#C59B27] gap-0.5"
                        role="img"
                        aria-label={`Rated ${rev.rating} out of 5`}
                      >
                        {[...Array(5)].map((_, i) => (
                          <Star
                            key={i}
                            aria-hidden="true"
                            className={`w-3.5 h-3.5 ${i < rev.rating ? "fill-[#C59B27]" : "text-stone-300"}`}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="text-xs sm:text-[13px] leading-relaxed line-clamp-3 text-[#66584E]">
                      &ldquo;{rev.comment}&rdquo;
                    </p>
                  </div>
                  <div className="pt-3 mt-3 border-t border-current/10 flex items-center gap-2.5">
                    <div
                      aria-hidden="true"
                      className="w-8 h-8 rounded-full bg-[#FDF2F2] text-[#B81D24] border border-[#C59B27]/40 flex items-center justify-center font-bold text-xs"
                    >
                      {(rev.name || "C").charAt(0).toUpperCase()}
                    </div>
                    <p className="text-xs sm:text-sm font-bold truncate">{rev.name}</p>
                  </div>
                </article>
              ))}
            </div>

            <div className="flex items-center justify-center gap-3 mt-4">
              <button
                type="button"
                onClick={() => scrollByCard(-1)}
                disabled={atStart}
                className="w-11 h-11 rounded-full bg-white border border-[#E8E1D3] text-[#1E1916] flex items-center justify-center cursor-pointer transition-opacity duration-fast disabled:opacity-40 disabled:cursor-default"
                aria-label="Previous review"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setIsModalOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-full bg-white border border-[#B81D24]/30 text-[#B81D24] text-xs sm:text-sm font-semibold cursor-pointer hover:bg-[#FDF2F2] transition-colors duration-fast"
              >
                <PenLine className="w-4 h-4" />
                <span>Write a Review</span>
              </button>
              <button
                type="button"
                onClick={() => scrollByCard(1)}
                disabled={atEnd}
                className="w-11 h-11 rounded-full bg-white border border-[#E8E1D3] text-[#1E1916] flex items-center justify-center cursor-pointer transition-opacity duration-fast disabled:opacity-40 disabled:cursor-default"
                aria-label="Next review"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Review Submission Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-modal-title"
            className="relative bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-[#E8E1D3] animate-enter-scale"
          >
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="absolute top-3 right-3 w-11 h-11 flex items-center justify-center rounded-full hover:bg-[#F4F0E7] text-[#66584E] cursor-pointer"
              aria-label="Close review form"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-4">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FDF2F2] text-[#B81D24] text-[11px] font-accent uppercase mb-1.5">
                <Sparkles className="w-3 h-3" />
                <span>Customer Feedback</span>
              </div>
              <h3 id="review-modal-title" className="font-serif text-xl sm:text-2xl font-bold text-[#1E1916]">
                Share Your Review
              </h3>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-3 p-3 rounded-xl bg-status-errorLight border border-[#B81D24]/20 text-status-error text-xs font-semibold"
              >
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="mb-3 p-3 rounded-xl bg-[#FDF2F2] border border-[#C59B27]/40 text-[#B81D24] text-xs font-semibold flex items-center gap-2"
              >
                <CheckCircle className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmitReview} className="space-y-4">
              <div>
                <p id="review-rating-label" className="block text-xs font-bold text-[#66584E] uppercase tracking-wider mb-1.5">
                  Rating *
                </p>
                <div className="flex items-center" role="group" aria-labelledby="review-rating-label">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`${star} star${star > 1 ? "s" : ""}`}
                      aria-pressed={rating === star}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => setRating(star)}
                      className="w-11 h-11 flex items-center justify-center cursor-pointer"
                    >
                      <Star
                        aria-hidden="true"
                        className={`w-7 h-7 ${
                          star <= (hoverRating || rating)
                            ? "fill-[#C59B27] text-[#C59B27]"
                            : "text-stone-200"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="review-name" className="block text-xs font-bold text-[#1E1916] mb-1">
                  Your Name *
                </label>
                <input
                  id="review-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E8E1D3] focus:border-[#B81D24] focus:outline-none bg-[#FAF8F4]"
                />
              </div>

              <div>
                <label htmlFor="review-comment" className="block text-xs font-bold text-[#1E1916] mb-1">
                  Your Review *
                </label>
                <textarea
                  id="review-comment"
                  required
                  rows={4}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share your experience with craftsmanship, finish, and packaging..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E8E1D3] focus:border-[#B81D24] focus:outline-none bg-[#FAF8F4] resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 min-h-[44px] rounded-full border border-[#E8E1D3] text-[#66584E] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 min-h-[44px] rounded-full bg-[#B81D24] hover:bg-[#96141A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors duration-fast"
                >
                  {submitting ? "Submitting…" : "Submit Review"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
