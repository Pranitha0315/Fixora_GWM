import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../app/router/route_names.dart';
import '../../../../app/theme/app_colors.dart';
import '../../../../app/theme/app_typography.dart';
import '../../../../core/backend/api_client.dart';
import '../../../../core/backend/fixora_config.dart';
import '../../../../core/backend/mechanic_backend.dart';
import '../../../../core/di/app_services.dart';
import '../../../../core/utils/nav.dart';
import '../../../../core/widgets/warm_ui.dart';
import '../../../auth/presentation/screens/status_screens.dart';

/// Garage PIN login: employee ID + PIN goes straight to Home.
/// Layout matches the Fixora REV shift-login reference (brand · photo · pills · join).
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, this.initialEmail = ''});
  final String initialEmail;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  /// Every employee ID starts with this; the mechanic types only the 3 digits.
  static const _idPrefix = 'EMP-';

  late final _idCtrl = TextEditingController(
    text: widget.initialEmail.contains('@') ? '' : widget.initialEmail.replaceAll(RegExp(r'\D'), ''),
  );
  final _secretCtrl = TextEditingController();
  bool _hide = true;
  bool _loading = false;
  String? _idError;
  String? _secretError;
  String? _error;

  @override
  void initState() {
    super.initState();
    final auth = AppServices.auth;
    if (auth.sessionExpired) {
      auth.sessionExpired = false;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          context.toast('Your session expired. Please sign in again.', icon: Icons.info_outline_rounded);
        }
      });
    }
  }

  @override
  void dispose() {
    _idCtrl.dispose();
    _secretCtrl.dispose();
    super.dispose();
  }

  Future<void> _signIn() async {
    FocusScope.of(context).unfocus();
    final id = _idCtrl.text.trim();
    final secret = _secretCtrl.text;
    setState(() {
      _idError = id.isEmpty ? 'Enter the 3 digits of your employee ID' : null;
      _secretError = secret.isEmpty ? 'Enter your PIN' : null;
      _error = null;
    });
    if (_idError != null || _secretError != null) return;

    setState(() => _loading = true);
    try {
      await MechanicBackend.instance.pinLogin('$_idPrefix${id.padLeft(3, '0')}', secret.trim());
      if (!mounted) return;
      _afterSignIn();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        if (e.isNetwork) {
          _error = "Can't reach the garage server at ${FixoraConfig.apiBase}. "
              'Start the backend, then try again.';
        } else {
          _error = e.status == 401 || e.status == 400 ? 'Employee ID or PIN is not right.' : e.message;
        }
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _afterSignIn() {
    context.goRoute(
      RouteNames.loading,
      extra: const LoadingArgs(
        title: 'Signing you in…',
        subtitle: 'Loading your jobs',
        nextRoute: RouteNames.shell,
      ),
    );
  }

  Future<void> _joinWithCode() async {
    final ctrl = TextEditingController();
    String? error;
    final code = await showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialog) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
          title: const Text('Join with invite code'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Enter the code from the SMS your workshop manager sent you.', style: AppText.label),
              const SizedBox(height: 12),
              TextField(
                controller: ctrl,
                autofocus: true,
                textCapitalization: TextCapitalization.characters,
                inputFormatters: [
                  FilteringTextInputFormatter.allow(RegExp(r'[A-Za-z0-9]')),
                  LengthLimitingTextInputFormatter(32),
                ],
                decoration: _fieldDec('Invite code', Icons.vpn_key_outlined, error),
                onChanged: (_) => setDialog(() => error = null),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
            TextButton(
              onPressed: () {
                final v = ctrl.text.trim().toUpperCase();
                if (v.length < 6) {
                  setDialog(() => error = 'Enter the full code from the SMS');
                  return;
                }
                Navigator.of(ctx).pop(v);
              },
              child: const Text('Continue'),
            ),
          ],
        ),
      ),
    );
    Future<void>.delayed(const Duration(milliseconds: 400), ctrl.dispose);
    if (code == null || !mounted) return;
    context.goRoute(RouteNames.acceptInvitation, extra: code);
  }

  InputDecoration _fieldDec(String hint, IconData icon, String? error, {Widget? suffix, Widget? prefix}) =>
      InputDecoration(
        hintText: hint,
        hintStyle: TextStyle(color: AppColors.muted.withValues(alpha: 0.75), fontWeight: FontWeight.w500),
        prefixIcon: prefix ?? Icon(icon, color: AppColors.ink, size: 22),
        suffixIcon: suffix,
        errorText: error,
        errorStyle: TextStyle(
          color: AppColors.danger,
          fontWeight: FontWeight.w600,
          fontSize: 12.5,
        ),
        filled: true,
        fillColor: const Color(0xFFF2F2F2),
        contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(999),
          borderSide: BorderSide.none,
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(999),
          borderSide: BorderSide(color: AppColors.primary.withValues(alpha: 0.35), width: 1.2),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(999),
          borderSide: BorderSide(color: AppColors.danger, width: 1.2),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(999),
          borderSide: BorderSide(color: AppColors.danger, width: 1.4),
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(999),
          borderSide: BorderSide.none,
        ),
      );

  Widget _revRules({Color? color}) {
    Widget bar(double w) => Container(
          width: w,
          height: 2.2,
          decoration: BoxDecoration(
            color: color ?? AppColors.primary,
            borderRadius: BorderRadius.circular(2),
          ),
        );
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        bar(18),
        const SizedBox(width: 4),
        bar(12),
        const SizedBox(width: 4),
        bar(7),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;

    final brand = Column(
      children: [
        Text(
          'Fixora',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontFamily: AppText.family,
            fontSize: 40,
            fontWeight: FontWeight.w800,
            height: 1.0,
            letterSpacing: -0.5,
            color: AppColors.ink,
          ),
        ),
        const SizedBox(height: 6),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            _revRules(),
            const SizedBox(width: 10),
            Text(
              'REV',
              style: TextStyle(
                fontFamily: AppText.family,
                fontSize: 15,
                fontWeight: FontWeight.w800,
                height: 1.0,
                letterSpacing: 1.2,
                color: AppColors.primary,
              ),
            ),
            const SizedBox(width: 10),
            Transform.flip(flipX: true, child: _revRules()),
          ],
        ),
        const SizedBox(height: 8),
        Text(
          'Smart Tools for Skilled Hands',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontFamily: AppText.family,
            fontSize: 13.5,
            fontWeight: FontWeight.w500,
            fontStyle: FontStyle.italic,
            height: 1.25,
            color: AppColors.ink,
          ),
        ),
      ],
    );

    final fields = AutofillGroup(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            controller: _idCtrl,
            keyboardType: TextInputType.number,
            textInputAction: TextInputAction.next,
            autofillHints: const [AutofillHints.username],
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(3)],
            onChanged: (_) => setState(() => _idError = null),
            decoration: _fieldDec('001', Icons.badge_outlined, _idError, prefix: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const SizedBox(width: 14),
                Icon(Icons.badge_outlined, color: AppColors.ink, size: 22),
                const SizedBox(width: 8),
                Text(
                  _idPrefix,
                  style: TextStyle(
                    fontFamily: AppText.family,
                    fontWeight: FontWeight.w800,
                    fontSize: 15,
                    color: AppColors.ink,
                  ),
                ),
              ],
            )).copyWith(prefixIconConstraints: const BoxConstraints(minWidth: 0, minHeight: 0)),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _secretCtrl,
            obscureText: _hide,
            textInputAction: TextInputAction.done,
            autofillHints: const [AutofillHints.password],
            inputFormatters: [LengthLimitingTextInputFormatter(64)],
            onChanged: (_) => setState(() => _secretError = null),
            onSubmitted: (_) => _signIn(),
            decoration: _fieldDec(
              'PIN',
              Icons.lock_outline_rounded,
              _secretError,
              suffix: IconButton(
                tooltip: _hide ? 'Show' : 'Hide',
                onPressed: () => setState(() => _hide = !_hide),
                icon: Icon(
                  _hide ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                  color: AppColors.muted,
                  size: 20,
                ),
              ),
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(
              _error!,
              style: AppText.label.copyWith(color: AppColors.danger, fontWeight: FontWeight.w700),
            ),
          ],
          const SizedBox(height: 16),
          ArrowPillButton(
            label: _loading ? 'Signing in…' : 'Start your shift',
            onPressed: _loading ? null : _signIn,
            height: 52,
            showArrow: false,
          ),
          const SizedBox(height: 14),
          Center(
            child: GestureDetector(
              onTap: _loading ? null : _joinWithCode,
              behavior: HitTestBehavior.opaque,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 4),
                child: Text.rich(
                  TextSpan(
                    style: TextStyle(
                      fontFamily: AppText.family,
                      fontSize: 13.5,
                      height: 1.3,
                      fontWeight: FontWeight.w600,
                    ),
                    children: [
                      TextSpan(text: 'New mechanic? ', style: TextStyle(color: AppColors.ink)),
                      TextSpan(
                        text: 'Join with Invite code',
                        style: TextStyle(color: AppColors.primary, fontWeight: FontWeight.w700),
                      ),
                    ],
                  ),
                  maxLines: 1,
                  softWrap: false,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                ),
              ),
            ),
          ),
        ],
      ),
    );

    return Scaffold(
      resizeToAvoidBottomInset: true,
      backgroundColor: const Color(0xFFFFFFFF),
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Zoomed out so mechanic + car stay fully visible (no crop).
          Image.asset(
            'assets/images/login_hero.jpg',
            fit: BoxFit.contain,
            alignment: Alignment.topCenter,
            filterQuality: FilterQuality.high,
            semanticLabel: 'Mechanic at work — Fixora Rev',
          ),
          SafeArea(
            child: LayoutBuilder(
              builder: (context, constraints) {
                final pad = EdgeInsets.fromLTRB(24, 12, 24, keyboard > 0 ? 8 : 20);
                // Brand in peach top band; form sits in lower white band over art.
                final column = Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    brand,
                    const Spacer(flex: 5),
                    fields,
                    if (keyboard == 0) const Spacer(flex: 1),
                  ],
                );

                if (keyboard > 0 || constraints.maxHeight < 560) {
                  return SingleChildScrollView(
                    padding: pad,
                    keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(minHeight: constraints.maxHeight - pad.vertical),
                      child: column,
                    ),
                  );
                }
                return Padding(padding: pad, child: column);
              },
            ),
          ),
        ],
      ),
    );
  }
}
