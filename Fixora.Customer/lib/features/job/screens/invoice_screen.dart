import 'package:flutter/material.dart';

import 'package:flutter/services.dart';
import '../../../core/core.dart';
import '../../rewards/my_rewards_screen.dart';
import 'pay_cash_sheet.dart';
import 'view_photos_screen.dart';

/// "Invoice" - service invoice with evidence and cash payment.
class InvoiceScreen extends StatelessWidget {
  const InvoiceScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final store = JobStore.instance;
    return ListenableBuilder(
      listenable: Listenable.merge([store, LoyaltyStore.instance]),
      builder: (context, _) {
        final paid = store.status == JobStatus.paid;
        final photos = store.media.where((m) => m.kind == MediaKind.photo).toList();
        return FxPage(
          title: 'Invoice',
          trailing: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              PillButton(
                label: 'Download',
                icon: Icons.download_rounded,
                onTap: () => showFxSnack(context, 'Invoice PDF saved to Downloads'),
              ),
              const SizedBox(width: 8),
             
PillButton(
  label: 'Share',
  icon: Icons.share_outlined,
  onTap: () async {
    final invoiceText = '''
FIXORA - SERVICE INVOICE

Job ID: ${store.jobId}
Vehicle: ${store.vehicle.name}
Registration: ${store.vehicle.plate}

SERVICE DETAILS

${(store.invoiceLines.isNotEmpty ? store.invoiceLines : store.items).map((item) => '${item.name}: ${lkr(item.amount, decimals: true)}').join('\n')}

Subtotal: ${lkr(store.invoiceSubtotal ?? store.subtotal, decimals: true)}
Tax: ${lkr(store.tax, decimals: true)}
Total Amount: ${lkr(store.total, decimals: true)}

Status: ${paid ? 'Paid' : 'Completed'}

Thank you for choosing Fixora.
''';

    try {
      await Clipboard.setData(
        ClipboardData(text: invoiceText),
      );

      if (!context.mounted) return;

      showFxSnack(
        context,
        'Invoice details copied successfully',
        icon: Icons.check_circle_outline,
      );
    } catch (_) {
      if (!context.mounted) return;

      showFxSnack(
        context,
        'Unable to copy invoice. Please try again.',
        icon: Icons.error_outline,
      );
    }
  },
),

            ],
          ),
          children: [
            FadeSlide(
              child: FxCard(
                padding: const EdgeInsets.fromLTRB(14, 16, 14, 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const IconTile(icon: Icons.description_outlined),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Service Invoice', style: AppText.h2.copyWith(fontSize: 19)),
                              const SizedBox(height: 3),
                              Text(store.jobId, style: AppText.muted.copyWith(fontSize: 13)),
                            ],
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            StatusPill(paid ? 'Paid' : store.invoiceIssued ? 'Unpaid' : 'Completed',
                                color: paid || !store.invoiceIssued ? AppColors.success : AppColors.warning,
                                icon: paid ? Icons.check_circle_rounded : Icons.receipt_long_outlined),
                            const SizedBox(height: 6),
                            Text(
                                store.invoiceIssuedAt != null
                                    ? dayTime(store.invoiceIssuedAt!)
                                    : store.isLive
                                        ? 'Not issued yet'
                                        : '27 Aug 2026, 02:10 PM',
                                style: AppText.small.copyWith(fontSize: 10.5)),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    VehicleStrip(
                      vehicle: store.vehicle,
                      compact: true,
                      trailing: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          _miniInfo(Icons.build_outlined, 'Service Type', 'Diagnosis & Repair'),
                          const SizedBox(height: 4),
                          _miniInfo(Icons.speed_rounded, 'Mileage', '${groupDigits(store.vehicle.mileageKm)} km'),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    Text('Service Details', style: AppText.h2),
                    const SizedBox(height: 10),
                    // Live: the garage's invoice lines; before it is issued (or in demo) the estimate items.
                    _InvoiceTable(items: store.invoiceLines.isNotEmpty ? store.invoiceLines : store.items),
                    const SizedBox(height: 12),
                    LayoutBuilder(
                      builder: (context, c) {
                        final note = Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: AppColors.primarySofter,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Icon(Icons.sticky_note_2_outlined, size: 18, color: AppColors.link),
                                  SizedBox(width: 6),
                                  Text('Service Note', style: AppText.label),
                                ],
                              ),
                              const SizedBox(height: 6),
                              Text(
                                'Replaced thermostat, coolant and front brake pads. '
                                'Completed wheel alignment. Test drive OK.',
                                style: AppText.muted.copyWith(fontSize: 12),
                              ),
                            ],
                          ),
                        );
                        final totals = Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: AppColors.surfaceSolid,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Column(
                            children: [
                              KVRow('Subtotal', lkr(store.invoiceSubtotal ?? store.subtotal, decimals: true),
                                  labelStyle: AppText.small.copyWith(color: AppColors.text),
                                  valueStyle: AppText.small.copyWith(color: AppColors.navy, fontWeight: FontWeight.w700)),
                              if (store.loyaltyDiscount > 0)
                                KVRow('Loyalty points', '− ${lkr(store.loyaltyDiscount, decimals: true)}',
                                    labelStyle: AppText.small.copyWith(color: AppColors.text),
                                    valueStyle: AppText.small.copyWith(color: AppColors.successText, fontWeight: FontWeight.w700)),
                              KVRow('Tax (VAT ${store.vatPercentLabel.toStringAsFixed(0)}%)', lkr(store.tax, decimals: true),
                                  labelStyle: AppText.small.copyWith(color: AppColors.text),
                                  valueStyle: AppText.small.copyWith(color: AppColors.navy, fontWeight: FontWeight.w700)),
                              const SizedBox(height: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                                decoration: BoxDecoration(
                                  color: AppColors.primarySoft,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: Text('Total Amount',
                                          style: TextStyle(
                                              fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.link)),
                                    ),
                                    Text(lkr(store.total, decimals: true),
                                        style: TextStyle(
                                            fontSize: 14.5, fontWeight: FontWeight.w800, color: AppColors.navy)),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        );
                        if (c.maxWidth < 360) {
                          return Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [totals, const SizedBox(height: 10), note],
                          );
                        }
                        return IntrinsicHeight(
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Expanded(child: note),
                              const SizedBox(width: 10),
                              Expanded(child: totals),
                            ],
                          ),
                        );
                      },
                    ),
                    const SizedBox(height: 10),
                    _PointsStrip(store: store, paid: paid),
                    SectionTitle(
                      'Media (Service Evidence)',
                      icon: Icons.photo_library_outlined,
                      action: 'View All (${store.media.length})',
                      onAction: () => context.push(const ViewPhotosScreen()),
                    ),
                    SizedBox(
                      height: 64,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        physics: const BouncingScrollPhysics(),
                        itemCount: photos.length,
                        separatorBuilder: (_, __) => const SizedBox(width: 8),
                        itemBuilder: (_, i) => SizedBox(
                          width: 76,
                          child: MediaTile(
                            item: photos[i],
                            radius: 10,
                            showBadge: false,
                            showExpand: false,
                            onTap: () => PhotoViewerScreen.open(context, photos, i),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    if (paid)
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: AppColors.successSoft,
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.verified_rounded, color: AppColors.success, size: 28),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Text(
                                'Paid ${lkr(store.paidAmount ?? store.total, decimals: true)} ${store.paidByText}.',
                                style: AppText.label,
                              ),
                            ),
                          ],
                        ),
                      )
                    else
                      PrimaryButton(
                        label: store.isLive && store.invoiceId == null ? 'Waiting for the Invoice' : 'Pay Now',
                        icon: Icons.payments_outlined,
                        onPressed: store.isLive && store.invoiceId == null ? null : () => showPayCashSheet(context),
                      ),
                  ],
                ),
              ),
            ),
          ],
        );
      },
    );
  }

  static Widget _miniInfo(IconData icon, String label, String value) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 16, color: AppColors.navy),
        const SizedBox(width: 6),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: AppColors.navy)),
            Text(value, style: TextStyle(fontSize: 10.5, color: AppColors.textMuted)),
          ],
        ),
      ],
    );
  }
}

class _InvoiceTable extends StatelessWidget {
  final List<EstimateItem> items;
  const _InvoiceTable({required this.items});

  @override
  Widget build(BuildContext context) {
    final head = TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: AppColors.navy);
    final cell = TextStyle(fontSize: 11, color: AppColors.text);
    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: Container(
        decoration: BoxDecoration(
          border: Border.all(color: AppColors.border),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          children: [
            Container(
              color: AppColors.primarySoft,
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 9),
              child: Row(
                children: [
                  SizedBox(width: 18, child: Text('#', style: head)),
                  Expanded(flex: 9, child: Text('Description', style: head)),
                  Expanded(flex: 3, child: Text('Qty', textAlign: TextAlign.center, style: head)),
                  Expanded(flex: 5, child: Text('Unit (LKR)', textAlign: TextAlign.right, style: head)),
                  Expanded(flex: 5, child: Text('Amount', textAlign: TextAlign.right, style: head)),
                ],
              ),
            ),
            for (var i = 0; i < items.length; i++)
              Container(
                color: i.isOdd ? AppColors.primarySofter : AppColors.surface,
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 9),
                child: Row(
                  children: [
                    SizedBox(width: 18, child: Text('${i + 1}', style: cell)),
                    Expanded(
                        flex: 9,
                        child: Text(items[i].name,
                            maxLines: 1, overflow: TextOverflow.ellipsis, style: cell)),
                    Expanded(
                        flex: 3,
                        child: Text(items[i].name.contains('Pads') ? '1 Set' : '${items[i].qty}',
                            textAlign: TextAlign.center, style: cell)),
                    Expanded(
                        flex: 5,
                        child: Text(groupDigits(items[i].unitPrice, decimals: true),
                            textAlign: TextAlign.right, style: cell)),
                    Expanded(
                        flex: 5,
                        child: Text(groupDigits(items[i].amount, decimals: true),
                            textAlign: TextAlign.right,
                            style: cell.copyWith(fontWeight: FontWeight.w700, color: AppColors.navy))),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// One line about loyalty points on this bill: the discount the customer's points gave.
class _PointsStrip extends StatelessWidget {
  final JobStore store;
  final bool paid;
  const _PointsStrip({required this.store, required this.paid});

  @override
  Widget build(BuildContext context) {
    final l = LoyaltyStore.instance;
    final IconData icon;
    final String text;
    // Points are earned only by safe driving, and used only when the customer chose
    // "Use my loyalty points" on the booking; so a bill only shows what was saved.
    if (store.loyaltyDiscount <= 0) return const SizedBox.shrink();
    if (paid) {
      icon = Icons.stars_rounded;
      text = 'You saved ${lkr(store.loyaltyDiscount)} with your safe-driving points.';
    } else {
      icon = Icons.redeem_rounded;
      text = '${(store.loyaltyDiscount / l.rupeesPerPoint).round()} points took ${lkr(store.loyaltyDiscount)} off this invoice.';
    }
    return Semantics(
      button: true,
      label: '$text Open My Rewards',
      excludeSemantics: true,
      child: FxPressable(
        radius: 14,
        onTap: () => context.push(const MyRewardsScreen()),
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: AppColors.successSoft, borderRadius: BorderRadius.circular(14)),
          child: Row(
            children: [
              Icon(icon, color: AppColors.successText, size: 22),
              const SizedBox(width: 10),
              Expanded(child: Text(text, style: AppText.label.copyWith(fontSize: 12.5))),
              Icon(Icons.chevron_right_rounded, color: AppColors.successText),
            ],
          ),
        ),
      ),
    );
  }
}
