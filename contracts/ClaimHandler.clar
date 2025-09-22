(define-constant ERR-UNAUTHORIZED u1000)
(define-constant ERR-CLAIM-EXISTS u4000)
(define-constant ERR-NOT-LOST u4001)
(define-constant ERR-TIMEOUT u4002)
(define-constant ERR-INVALID-TRACKING-ID u4003)
(define-constant ERR-INVALID-CLAIMANT u4004)
(define-constant ERR-INVALID-PAYOUT u4005)
(define-constant ERR-CLAIM-NOT-FOUND u4006)
(define-constant ERR-INVALID-STATUS u4007)
(define-constant ERR-INVALID-TIMESTAMP u4008)
(define-constant ERR-ORACLE-NOT-VERIFIED u4009)
(define-constant ERR-INVALID-CONFIDENCE u4010)
(define-constant ERR-CLAIM-ALREADY-APPROVED u4011)
(define-constant ERR-CLAIM-NOT-APPROVED u4012)
(define-constant ERR-INVALID-DISPUTE-REASON u4013)
(define-constant ERR-DISPUTE-ALREADY_EXISTS u4014)
(define-constant ERR-INVALID-VOTE u4015)
(define-constant ERR-VOTE-ALREADY_CAST u4016)
(define-constant ERR-INVALID-APPROVAL-THRESHOLD u4017)
(define-constant ERR-MAX_CLAIMS_EXCEEDED u4018)
(define-constant ERR-INVALID-GRACE_PERIOD u4019)
(define-constant ERR-INVALID-PACKAGE_VALUE u4020)

(define-data-var next-claim-id uint u0)
(define-data-var max-claims uint u10000)
(define-data-var approval-threshold uint u50)
(define-data-var grace-period uint u10)
(define-data-var oracle-confidence-min uint u70)

(define-map claims
  uint
  {
    tracking-id: (string-ascii 50),
    claimant: principal,
    filed-at: uint,
    approved: bool,
    payout: uint,
    status: (string-ascii 20),
    package-value: uint,
    premium-paid: uint,
    oracle-status: (string-ascii 20),
    oracle-confidence: uint,
    dispute-active: bool
  }
)

(define-map claims-by-tracking
  (string-ascii 50)
  uint
)

(define-map claim-disputes
  uint
  {
    reason: (string-ascii 200),
    votes-for: uint,
    votes-against: uint,
    resolved: bool,
    resolution-timestamp: uint
  }
)

(define-map claim-votes
  {claim-id: uint, voter: principal}
  bool
)

(define-map claim-updates
  uint
  {
    updated-at: uint,
    updater: principal,
    new-status: (string-ascii 20),
    previous-status: (string-ascii 20)
  }
)

(define-read-only (get-claim (id uint))
  (map-get? claims id)
)

(define-read-only (get-claim-id-by-tracking (tracking-id (string-ascii 50)))
  (map-get? claims-by-tracking tracking-id)
)

(define-read-only (get-claim-dispute (id uint))
  (map-get? claim-disputes id)
)

(define-read-only (get-claim-update (id uint))
  (map-get? claim-updates id)
)

(define-read-only (has-voted (id uint) (voter principal))
  (is-some (map-get? claim-votes {claim-id: id, voter: voter}))
)

(define-read-only (is-claim-filed (tracking-id (string-ascii 50)))
  (is-some (map-get? claims-by-tracking tracking-id))
)

(define-private (validate-tracking-id (id (string-ascii 50)))
  (if (and (> (len id) u0) (<= (len id) u50))
    (ok true)
    (err ERR-INVALID-TRACKING-ID)
  )
)

(define-private (validate-claimant (claimant principal))
  (if (not (is-eq claimant tx-sender))
    (ok true)
    (err ERR-INVALID-CLAIMANT)
  )
)

(define-private (validate-payout (amount uint))
  (if (> amount u0)
    (ok true)
    (err ERR-INVALID-PAYOUT)
  )
)

(define-private (validate-status (status (string-ascii 20)))
  (if (or (is-eq status "filed") (is-eq status "approved") (is-eq status "rejected") (is-eq status "disputed"))
    (ok true)
    (err ERR-INVALID-STATUS)
  )
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR-INVALID-TIMESTAMP)
  )
)

(define-private (validate-oracle-status (status (string-ascii 20)))
  (if (is-eq status "lost")
    (ok true)
    (err ERR-NOT-LOST)
  )
)

(define-private (validate-oracle-confidence (confidence uint))
  (if (>= confidence (var-get oracle-confidence-min))
    (ok true)
    (err ERR-INVALID-CONFIDENCE)
  )
)

(define-private (validate-package-value (value uint))
  (if (> value u0)
    (ok true)
    (err ERR-INVALID-PACKAGE_VALUE)
  )
)

(define-private (validate-premium-paid (premium uint))
  (if (> premium u0)
    (ok true)
    (err ERR-INVALID-CONTRIB-AMOUNT)
  )
)

(define-private (validate-dispute-reason (reason (string-ascii 200)))
  (if (and (> (len reason) u0) (<= (len reason) u200))
    (ok true)
    (err ERR-INVALID-DISPUTE-REASON)
  )
)

(define-private (validate-vote (vote bool))
  (ok true)
)

(define-private (validate-approval-threshold (threshold uint))
  (if (and (> threshold u0) (<= threshold u100))
    (ok true)
    (err ERR-INVALID-APPROVAL-THRESHOLD)
  )
)

(define-private (validate-grace-period (period uint))
  (if (and (> period u0) (<= period u50))
    (ok true)
    (err ERR-INVALID-GRACE_PERIOD)
  )
)

(define-public (set-approval-threshold (new-threshold uint))
  (begin
    (asserts! (is-eq tx-sender (as-contract tx-sender)) (err ERR-UNAUTHORIZED))
    (try! (validate-approval-threshold new-threshold))
    (var-set approval-threshold new-threshold)
    (ok true)
  )
)

(define-public (set-grace-period (new-period uint))
  (begin
    (asserts! (is-eq tx-sender (as-contract tx-sender)) (err ERR-UNAUTHORIZED))
    (try! (validate-grace-period new-period))
    (var-set grace-period new-period)
    (ok true)
  )
)

(define-public (set-oracle-confidence-min (new-min uint))
  (begin
    (asserts! (is-eq tx-sender (as-contract tx-sender)) (err ERR-UNAUTHORIZED))
    (asserts! (>= new-min u50) (err ERR-INVALID-CONFIDENCE))
    (var-set oracle-confidence-min new-min)
    (ok true)
  )
)

(define-public (set-max-claims (new-max uint))
  (begin
    (asserts! (is-eq tx-sender (as-contract tx-sender)) (err ERR-UNAUTHORIZED))
    (asserts! (> new-max u0) (err ERR-MAX_CLAIMS_EXCEEDED))
    (var-set max-claims new-max)
    (ok true)
  )
)

(define-public (file-claim (tracking-id (string-ascii 50)) (package-value uint) (premium-paid uint) (oracle-status (string-ascii 20)) (oracle-confidence uint))
  (let (
    (claimant tx-sender)
    (next-id (var-get next-claim-id))
    (now block-height)
  )
    (asserts! (< next-id (var-get max-claims)) (err ERR-MAX_CLAIMS_EXCEEDED))
    (try! (validate-tracking-id tracking-id))
    (try! (validate-package-value package-value))
    (try! (validate-premium-paid premium-paid))
    (try! (validate-oracle-status oracle-status))
    (try! (validate-oracle-confidence oracle-confidence))
    (asserts! (not (is-claim-filed tracking-id)) (err ERR-CLAIM-EXISTS))
    (asserts! (>= now (+ now (var-get grace-period))) (err ERR-TIMEOUT))
    (map-set claims next-id
      {
        tracking-id: tracking-id,
        claimant: claimant,
        filed-at: now,
        approved: false,
        payout: package-value,
        status: "filed",
        package-value: package-value,
        premium-paid: premium-paid,
        oracle-status: oracle-status,
        oracle-confidence: oracle-confidence,
        dispute-active: false
      }
    )
    (map-set claims-by-tracking tracking-id next-id)
    (var-set next-claim-id (+ next-id u1))
    (print { event: "claim-filed", id: next-id, tracking-id: tracking-id })
    (ok next-id)
  )
)

(define-public (approve-claim (id uint))
  (let ((claim (map-get? claims id)))
    (match claim
      c
      (begin
        (asserts! (is-eq tx-sender (as-contract tx-sender)) (err ERR-UNAUTHORIZED))
        (asserts! (not (get approved c)) (err ERR-CLAIM-ALREADY-APPROVED))
        (asserts! (not (get dispute-active c)) (err ERR-INVALID-STATUS))
        (map-set claims id
          (merge c { approved: true, status: "approved" })
        )
        (map-set claim-updates id
          {
            updated-at: block-height,
            updater: tx-sender,
            new-status: "approved",
            previous-status: (get status c)
          }
        )
        (print { event: "claim-approved", id: id })
        (ok true)
      )
      (err ERR-CLAIM-NOT-FOUND)
    )
  )
)

(define-public (reject-claim (id uint))
  (let ((claim (map-get? claims id)))
    (match claim
      c
      (begin
        (asserts! (is-eq tx-sender (as-contract tx-sender)) (err ERR-UNAUTHORIZED))
        (asserts! (not (get approved c)) (err ERR-CLAIM-ALREADY-APPROVED))
        (map-set claims id
          (merge c { approved: false, status: "rejected" })
        )
        (map-set claim-updates id
          {
            updated-at: block-height,
            updater: tx-sender,
            new-status: "rejected",
            previous-status: (get status c)
          }
        )
        (print { event: "claim-rejected", id: id })
        (ok true)
      )
      (err ERR-CLAIM-NOT-FOUND)
    )
  )
)

(define-public (initiate-dispute (id uint) (reason (string-ascii 200)))
  (let ((claim (map-get? claims id)))
    (match claim
      c
      (begin
        (asserts! (not (get dispute-active c)) (err ERR-DISPUTE_ALREADY_EXISTS))
        (asserts! (not (get approved c)) (err ERR-CLAIM-ALREADY-APPROVED))
        (try! (validate-dispute-reason reason))
        (map-set claims id
          (merge c { dispute-active: true, status: "disputed" })
        )
        (map-set claim-disputes id
          {
            reason: reason,
            votes-for: u0,
            votes-against: u0,
            resolved: false,
            resolution-timestamp: u0
          }
        )
        (map-set claim-updates id
          {
            updated-at: block-height,
            updater: tx-sender,
            new-status: "disputed",
            previous-status: (get status c)
          }
        )
        (print { event: "dispute-initiated", id: id, reason: reason })
        (ok true)
      )
      (err ERR-CLAIM-NOT-FOUND)
    )
  )
)

(define-public (vote-on-dispute (id uint) (vote bool))
  (let ((dispute (map-get? claim-disputes id))
        (claim (map-get? claims id)))
    (match claim
      c
      (match dispute
        d
        (begin
          (asserts! (get dispute-active c) (err ERR-INVALID-STATUS))
          (asserts! (not (get resolved d)) (err ERR-INVALID-STATUS))
          (asserts! (not (has-voted id tx-sender)) (err ERR-VOTE_ALREADY_CAST))
          (try! (validate-vote vote))
          (let (
            (new-for (if vote (+ (get votes-for d) u1) (get votes-for d)))
            (new-against (if vote (get votes-against d) (+ (get votes-against d) u1)))
          )
            (map-set claim-disputes id
              (merge d { votes-for: new-for, votes-against: new-against })
            )
            (map-set claim-votes {claim-id: id, voter: tx-sender} vote)
            (print { event: "dispute-vote", id: id, voter: tx-sender, vote: vote })
            (ok true)
          )
        )
        (err ERR-CLAIM-NOT-FOUND)
      )
      (err ERR-CLAIM-NOT-FOUND)
    )
  )
)

(define-public (resolve-dispute (id uint))
  (let ((dispute (map-get? claim-disputes id))
        (claim (map-get? claims id)))
    (match claim
      c
      (match dispute
        d
        (begin
          (asserts! (is-eq tx-sender (as-contract tx-sender)) (err ERR-UNAUTHORIZED))
          (asserts! (get dispute-active c) (err ERR-INVALID-STATUS))
          (asserts! (not (get resolved d)) (err ERR-INVALID-STATUS))
          (let (
            (total-votes (+ (get votes-for d) (get votes-against d)))
            (for-percent (if (> total-votes u0) (/ (* (get votes-for d) u100) total-votes) u0))
          )
            (if (>= for-percent (var-get approval-threshold))
              (begin
                (map-set claims id
                  (merge c { approved: false, status: "rejected", dispute-active: false })
                )
                (map-set claim-disputes id
                  (merge d { resolved: true, resolution-timestamp: block-height })
                )
                (map-set claim-updates id
                  {
                    updated-at: block-height,
                    updater: tx-sender,
                    new-status: "rejected",
                    previous-status: (get status c)
                  }
                )
                (print { event: "dispute-resolved", id: id, outcome: "rejected" })
              )
              (begin
                (map-set claims id
                  (merge c { approved: true, status: "approved", dispute-active: false })
                )
                (map-set claim-disputes id
                  (merge d { resolved: true, resolution-timestamp: block-height })
                )
                (map-set claim-updates id
                  {
                    updated-at: block-height,
                    updater: tx-sender,
                    new-status: "approved",
                    previous-status: (get status c)
                  }
                )
                (print { event: "dispute-resolved", id: id, outcome: "approved" })
              )
            )
            (ok true)
          )
        )
        (err ERR-CLAIM-NOT-FOUND)
      )
      (err ERR-CLAIM-NOT-FOUND)
    )
  )
)

(define-public (withdraw-claim (id uint))
  (let ((claim (map-get? claims id)))
    (match claim
      c
      (begin
        (asserts! (is-eq (get claimant c) tx-sender) (err ERR-UNAUTHORIZED))
        (asserts! (not (get approved c)) (err ERR-CLAIM-ALREADY-APPROVED))
        (asserts! (not (get dispute-active c)) (err ERR-INVALID-STATUS))
        (map-set claims id
          (merge c { status: "withdrawn" })
        )
        (map-set claim-updates id
          {
            updated-at: block-height,
            updater: tx-sender,
            new-status: "withdrawn",
            previous-status: (get status c)
          }
        )
        (print { event: "claim-withdrawn", id: id })
        (ok true)
      )
      (err ERR-CLAIM-NOT-FOUND)
    )
  )
)

(define-public (get-claim-count)
  (ok (var-get next-claim-id))
)

(define-public (check-claim-existence (tracking-id (string-ascii 50)))
  (ok (is-claim-filed tracking-id))
)