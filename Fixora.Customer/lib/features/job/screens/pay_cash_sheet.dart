import 'package:flutter/material.dart';

import '../../../core/backend/api_client.dart';
import '../../../core/core.dart';
import '../../../data/remote/customer_backend.dart';
import '../../payments/add_card_screen.dart';
import '../widgets/job_widgets.dart';

/// "Pay" dialog: pay now with the saved card (typed in once), or pay at the counter.
Future<void> showPayCashSheet(BuildContext context) {
  return showGeneralDialog<void>(
    context: context,
    barrierDismissible: true,
    barrierLabel: 'close',
    barrierColor: const Color(0xFF0B1418).o(0.45),
    transitionDuration: const Duration(milliseconds: 320),
    pageBuilder: (ctx, _, __) => const _PayDialog(),
    transitionBuilder: (_, anim, __, child) {
      final c = CurvedAnimation(parent: anim, curve: Curves.easeOutCubic);
      return FadeTransition(
        opacity: anim,
        child: SlideTransition(
          position: Tween(begin: const Offset(0, 0.06), end: Offset.zero).animate(c),
          child: child,
        ),
      );
    },
  );
}

enum _Method { card, counter }

class _PayDialog extends StatefulWidget {
  const _PayDialog();

  @override
  State<_PayDialog> createState() => _PayDialogState();
}

class _PayDialogState extends State<_PayDialog> {
  _Method _method = _Method.card;
  SavedCard? _card;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    _card = SavedCardStore.instance.card;
    SavedCardStore.instance.load().then((card) {
      if (mounted) setState(() => _card = card);
    });
  }

  bool get _cardUsable => _card != null && !_card!.expired;

  Future<SavedCard?> _addCard() async {
    final card = await Navigator.of(context).push<SavedCard>(fxRoute<SavedCard>(const AddCardScreen()));
    if (card != null && mounted) {
      setState(() {
        _card = card;
        _method = _Method.card;
      });
    }
    return card;
  }

  Future<void> _removeCard() async {
    await SavedCardStore.instance.remove();
    if (mounted) setState(() => _card = null);
  }

  Future<void> _confirm() async {
    if (_method == _Method.counter) {
      _payAtCounter();
      return;
    }
    var card = _card;
    if (card == null || card.expired) {
      card = await _addCard();
      if (card == null || !mounted) return;
    }
    final store = JobStore.instance;
    final total = store.total;
    final backend = CustomerBackend.instance;
    setState(() => _loading = true);
    try {
      if (backend.live && store.isLive) {
        await backend.payInvoiceByCard(card);
      } else {
        await Future<void>.delayed(const Duration(milliseconds: 1200));
        store.recordCardPayment(total, card.label);
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      showFxSnack(context, e.message, icon: Icons.error_outline_rounded);
      return;
    }
    if (!mounted) return;
    final paid = store.paidAmount ?? total;
    final nav = Navigator.of(context);
    nav.pop();
    showSuccessDialog<void>(
      nav.context,
      title: 'Payment Successful',
      message: '${lkr(paid, decimals: true)} paid with ${card.label}. The garage has been told and your receipt is in Invoices.\n\nTest mode: no real money was charged.',
      actions: (d) => [
        Expanded(
          child: PrimaryButton(
            label: 'Done',
            height: 48,
            onPressed: () => Navigator.of(d).pop(),
          ),
        ),
      ],
    );
  }

  void _payAtCounter() {
    final store = JobStore.instance;
    final nav = Navigator.of(context);
    nav.pop();
    showSuccessDialog<void>(
      nav.context,
      title: 'Pay at the Counter',
      message: 'Show invoice ${store.invoiceNumber ?? store.jobId} at the counter and pay ${lkr(store.total, decimals: true)} '
          'by cash, card or bank transfer. When the garage records it, this invoice turns Paid and you get a notification.',
      actions: (d) => [
        Expanded(
          child: PrimaryButton(
            label: 'OK',
            height: 48,
            onPressed: () => Navigator.of(d).pop(),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final store = JobStore.instance;
    final card = _card;
    return Center(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(16, 40, 16, 40 + MediaQuery.of(context).viewInsets.bottom),
        child: Material(
          color: Colors.transparent,
          child: Container(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(26),
              boxShadow: AppShadows.card,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                CardHeader(
                  icon: Icons.payments_outlined,
                  title: 'Pay Invoice',
                  subtitle: store.invoiceNumber == null ? 'Choose how you want to pay.' : 'Invoice ${store.invoiceNumber}',
                  trailing: GestureDetector(
                    onTap: () => Navigator.of(context).pop(),
                    child: Padding(
                      padding: EdgeInsets.only(left: 6),
                      child: Icon(Icons.close_rounded, color: AppColors.navy),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                VehicleStrip(
                  vehicle: store.vehicle,
                  compact: true,
                  trailing: const CurrentStepBadge(
                    label: 'Service Type',
                    value: 'Diagnosis & Repair',
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(colors: [AppColors.adapt(Color(0xFFECFDFC)), AppColors.adapt(Color(0xFFE0FCFA))]),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Column(
                    children: [
                      Text('Bill (tax already included)',
                          style: AppText.muted.copyWith(fontSize: 13, color: AppColors.navy)),
                      const SizedBox(height: 8),
                      KVRow(
                        'Subtotal',
                        lkr(store.invoiceSubtotal ?? store.subtotal, decimals: true),
                        labelStyle: AppText.small.copyWith(color: AppColors.navy),
                        valueStyle: AppText.small.copyWith(color: AppColors.navy, fontWeight: FontWeight.w700),
                      ),
                      if (store.loyaltyDiscount > 0)
                        KVRow(
                          'Loyalty',
                          '− ${lkr(store.loyaltyDiscount, decimals: true)}',
                          labelStyle: AppText.small.copyWith(color: AppColors.navy),
                          valueStyle: AppText.small.copyWith(color: AppColors.successText, fontWeight: FontWeight.w700),
                        ),
                      KVRow(
                        'Tax (VAT ${store.vatPercentLabel.toStringAsFixed(0)}%)',
                        lkr(store.tax, decimals: true),
                        labelStyle: AppText.small.copyWith(color: AppColors.navy),
                        valueStyle: AppText.small.copyWith(color: AppColors.navy, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 6),
                      Text(lkr(store.total, decimals: true),
                          style: TextStyle(
                              fontSize: 26, fontWeight: FontWeight.w800, color: AppColors.link)),
                      Text('Total to pay',
                          style: AppText.muted.copyWith(fontSize: 12, color: AppColors.navy)),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                Text('Payment Method', style: AppText.h2),
                const SizedBox(height: 10),
                _MethodTile(
                  selected: _method == _Method.card,
                  icon: Icons.credit_card_rounded,
                  title: card == null ? 'Credit / Debit Card' : card.label,
                  subtitle: card == null
                      ? 'Add your card once, pay in one tap next time'
                      : card.expired
                          ? 'Expired ${card.expiry} · add a new card'
                          : 'Saved card · expires ${card.expiry}',
                  onTap: () => setState(() => _method = _Method.card),
                  trailing: card == null
                      ? null
                      : PopupMenuButton<String>(
                          tooltip: 'Card options',
                          icon: Icon(Icons.more_vert_rounded, color: AppColors.textMuted),
                          onSelected: (v) => v == 'change' ? _addCard() : _removeCard(),
                          itemBuilder: (_) => const [
                            PopupMenuItem(value: 'change', child: Text('Use another card')),
                            PopupMenuItem(value: 'remove', child: Text('Remove saved card')),
                          ],
                        ),
                ),
                _MethodTile(
                  selected: _method == _Method.counter,
                  icon: Icons.storefront_outlined,
                  title: 'Pay at the Counter',
                  subtitle: 'Cash, card or bank transfer · the garage confirms it',
                  onTap: () => setState(() => _method = _Method.counter),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: OutlineButton2(
                        label: 'Cancel',
                        height: 50,
                        onPressed: () => Navigator.of(context).pop(),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      flex: 2,
                      child: PrimaryButton(
                        label: _method == _Method.counter
                            ? 'Pay at Counter'
                            : _cardUsable
                                ? 'Pay ${lkr(store.total)}'
                                : 'Add Card & Pay',
                        icon: _method == _Method.counter ? Icons.storefront_outlined : Icons.lock_outline_rounded,
                        height: 50,
                        fontSize: 15,
                        loading: _loading,
                        onPressed: _loading ? null : _confirm,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _MethodTile extends StatelessWidget {
  const _MethodTile({
    required this.selected,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
    this.trailing,
  });

  final bool selected;
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: () {
        AppState.instance.feedback();
        onTap();
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        margin: const EdgeInsets.only(bottom: 8),
        padding: EdgeInsets.fromLTRB(12, 11, trailing == null ? 12 : 0, 11),
        decoration: BoxDecoration(
          color: selected ? AppColors.primarySofter : AppColors.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: selected ? AppColors.primary : AppColors.border, width: selected ? 1.6 : 1),
        ),
        child: Row(
          children: [
            Icon(selected ? Icons.radio_button_checked_rounded : Icons.radio_button_unchecked_rounded,
                color: selected ? AppColors.primary : AppColors.textFaint),
            const SizedBox(width: 10),
            Icon(icon, color: AppColors.link),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: AppText.h3.copyWith(fontSize: 14.5)),
                  Text(subtitle, style: AppText.small.copyWith(fontSize: 11.5)),
                ],
              ),
            ),
            if (trailing != null) trailing!,
          ],
        ),
      ),
    );
  }
}
