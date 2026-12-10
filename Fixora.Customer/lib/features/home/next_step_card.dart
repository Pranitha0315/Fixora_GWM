import 'package:flutter/material.dart';

import '../../core/core.dart';
import '../job/screens/approval_request_screen.dart';
import '../job/screens/invoice_screen.dart';
import '../job/screens/job_tracker_screen.dart';
import '../vehicles/add_vehicle_screen.dart';

/// Where the "Next step" button takes the customer.
enum NextStepTarget { addVehicle, approve, track, pay, bookings }

/// The one thing the customer should do (or know) right now.
@immutable
class NextStep {
  const NextStep({
    required this.title,
    required this.body,
    required this.action,
    required this.target,
    required this.icon,
    required this.urgent,
  });

  final String title;
  final String body;
  final String action;
  final NextStepTarget target;
  final IconData icon;

  /// true when the garage is waiting for the customer (approve, pay).
  final bool urgent;
}

/// Picks the customer's next step from what the app knows, most important first.
/// Returns null when there is nothing to do (the Book Service card covers that).
NextStep? nextStepFor({
  required bool hasVehicle,
  required bool hasActiveJob,
  required JobStore store,
  required Booking? upcoming,
}) {
  if (!hasVehicle) {
    return const NextStep(
      title: 'Add your vehicle',
      body: 'Add it once to book services, approve repairs and pay in the app.',
      action: 'Add Vehicle',
      target: NextStepTarget.addVehicle,
      icon: Icons.directions_car_outlined,
      urgent: false,
    );
  }

  if (hasActiveJob) {
    final garage = store.isLive ? store.garageStatus : null;
    final waitingForGarage =
        store.isLive && (store.decisionSent || garage == 'AwaitingRelease' || garage == 'AwaitingManagerReview');
    switch (store.status) {
      case JobStatus.awaitingApproval:
        if (!waitingForGarage) {
          return NextStep(
            title: 'Approve your repair estimate',
            body: 'The garage needs your OK on ${lkr(store.total)} before the work starts.',
            action: 'Review Estimate',
            target: NextStepTarget.approve,
            icon: Icons.fact_check_outlined,
            urgent: true,
          );
        }
        return NextStep(
          title: garage == 'AwaitingManagerReview' ? 'The garage is pricing your repair' : 'The garage is starting your repair',
          body: garage == 'AwaitingManagerReview'
              ? 'The mechanic found the problem. You will get the estimate to approve here.'
              : 'Thanks for approving. The mechanic starts once the manager releases the work.',
          action: 'Track Repair',
          target: NextStepTarget.track,
          icon: Icons.hourglass_top_rounded,
          urgent: false,
        );
      case JobStatus.changesRequested:
        return const NextStep(
          title: 'Your change request is with the garage',
          body: 'The manager will reply and update your estimate.',
          action: 'Track Repair',
          target: NextStepTarget.track,
          icon: Icons.forum_outlined,
          urgent: false,
        );
      case JobStatus.diagnosis:
        return const NextStep(
          title: 'Your car is being checked',
          body: 'The mechanic is finding the problem. Photos and findings appear here.',
          action: 'Track Repair',
          target: NextStepTarget.track,
          icon: Icons.search_rounded,
          urgent: false,
        );
      case JobStatus.inProgress:
        return NextStep(
          title: 'Your car is being repaired',
          body: 'Now: ${store.currentStepLabel}. You will be told when it is ready.',
          action: 'Track Repair',
          target: NextStepTarget.track,
          icon: Icons.build_circle_outlined,
          urgent: false,
        );
      case JobStatus.completed:
        if (store.isLive && store.invoiceId == null) {
          return const NextStep(
            title: 'Your car is ready',
            body: 'The garage is preparing your invoice. You can pay here once it arrives.',
            action: 'View Details',
            target: NextStepTarget.track,
            icon: Icons.check_circle_outline_rounded,
            urgent: false,
          );
        }
        return NextStep(
          title: 'Your car is ready. Pay ${lkr(store.total)}',
          body: 'Pay with your saved card in one tap, or at the counter when you pick it up.',
          action: 'Pay Now',
          target: NextStepTarget.pay,
          icon: Icons.payments_outlined,
          urgent: true,
        );
      case JobStatus.paid:
        break;
    }
  }

  if (upcoming != null) {
    final when = '${weekdayShort(upcoming.date)}, ${dayMonthYear(upcoming.date)} · ${time12(upcoming.date)}';
    final waiting = upcoming.statusLabel == 'Waiting for garage';
    return NextStep(
      title: waiting ? 'Booking sent. Waiting for the garage' : 'Your booking is confirmed',
      body: waiting
          ? '${upcoming.service} on $when. You get a notification when the garage confirms.'
          : '${upcoming.service} on $when. Bring your car to ${upcoming.garage}.',
      action: 'View Booking',
      target: NextStepTarget.bookings,
      icon: waiting ? Icons.schedule_rounded : Icons.event_available_rounded,
      urgent: false,
    );
  }
  return null;
}

/// "Next step" card at the top of Home: one sentence and one button.
class NextStepCard extends StatelessWidget {
  const NextStepCard({super.key, required this.step});

  final NextStep step;

  void _go(BuildContext context) {
    switch (step.target) {
      case NextStepTarget.addVehicle:
        context.push(const AddVehicleScreen());
      case NextStepTarget.approve:
        context.push(const ApprovalRequestScreen());
      case NextStepTarget.track:
        context.push(const JobTrackerScreen());
      case NextStepTarget.pay:
        context.push(const InvoiceScreen());
      case NextStepTarget.bookings:
        NavController.goToTab(context, 1);
    }
  }

  @override
  Widget build(BuildContext context) {
    final accent = step.urgent ? AppColors.warning : AppColors.primary;
    return Semantics(
      container: true,
      label: 'Next step: ${step.title}',
      child: Container(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
        decoration: BoxDecoration(
          color: step.urgent ? AppColors.warningSoft : AppColors.primarySoft,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: accent.o(0.35)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(color: AppColors.surfaceSolid, borderRadius: BorderRadius.circular(14)),
                  child: Icon(step.icon, color: accent),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('NEXT STEP',
                          style: AppText.small.copyWith(
                              fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 0.8, color: accent)),
                      const SizedBox(height: 2),
                      Text(step.title, style: AppText.h3.copyWith(fontSize: 16)),
                      const SizedBox(height: 4),
                      Text(step.body, style: AppText.small.copyWith(fontSize: 12.5, color: AppColors.text)),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            PrimaryButton(
              label: step.action,
              trailingIcon: Icons.arrow_forward_rounded,
              height: 46,
              fontSize: 15,
              onPressed: () => _go(context),
            ),
          ],
        ),
      ),
    );
  }
}
