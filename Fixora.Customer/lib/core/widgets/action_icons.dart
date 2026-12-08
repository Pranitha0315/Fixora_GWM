import 'package:flutter/material.dart';

import '../theme/app_colors.dart';

/// Hand-drawn icons for the two big Home actions.

/// Red emergency siren: dome light on a dark base — hard blink + glow.
class SirenIcon extends StatefulWidget {
  const SirenIcon({super.key, this.size = 30, this.animate = true});

  final double size;
  final bool animate;

  @override
  State<SirenIcon> createState() => _SirenIconState();
}

class _SirenIconState extends State<SirenIcon> with SingleTickerProviderStateMixin {
  late final AnimationController _pulse =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 380));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final still = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (widget.animate && !still) {
      if (!_pulse.isAnimating) _pulse.repeat(reverse: true);
    } else {
      _pulse
        ..stop()
        ..value = 1;
    }
  }

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: AnimatedBuilder(
        animation: _pulse,
        builder: (context, _) {
          final t = Curves.easeInOutCubic.transform(_pulse.value);
          return CustomPaint(
            size: Size.square(widget.size),
            painter: _SirenPainter(
              rays: 0.1 + 0.9 * t,
              bulb: 0.12 + 0.88 * t,
              base: AppColors.navy,
            ),
          );
        },
      ),
    );
  }
}

class _SirenPainter extends CustomPainter {
  _SirenPainter({required this.rays, required this.bulb, required this.base});

  final double rays;
  final double bulb;
  final Color base;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 24;
    canvas.scale(s);

    if (bulb > 0.4) {
      final glow = (bulb - 0.4) / 0.6;
      canvas.drawCircle(
        const Offset(12, 13.2),
        9.5,
        Paint()..color = AppColors.danger.withValues(alpha: 0.18 * glow),
      );
      canvas.drawCircle(
        const Offset(12, 13.2),
        6.8,
        Paint()..color = AppColors.danger.withValues(alpha: 0.28 * glow),
      );
    }

    final ray = Paint()
      ..color = AppColors.danger.withValues(alpha: rays)
      ..strokeWidth = 2.0
      ..strokeCap = StrokeCap.round;
    canvas
      ..drawLine(const Offset(12, 0.8), const Offset(12, 3.4), ray)
      ..drawLine(const Offset(3.8, 3.8), const Offset(5.8, 5.8), ray)
      ..drawLine(const Offset(20.2, 3.8), const Offset(18.2, 5.8), ray)
      ..drawLine(const Offset(0.6, 10.8), const Offset(3.2, 10.8), ray)
      ..drawLine(const Offset(20.8, 10.8), const Offset(23.4, 10.8), ray);

    final dome = Path()
      ..moveTo(6, 18)
      ..lineTo(6, 12.5)
      ..arcToPoint(const Offset(18, 12.5), radius: const Radius.circular(6))
      ..lineTo(18, 18)
      ..close();
    final lit = Color.lerp(const Color(0xFF4A0000), const Color(0xFFFF1744), bulb)!;
    canvas.drawPath(dome, Paint()..color = lit);

    final lamp = Color.lerp(const Color(0xFF5D4037), const Color(0xFFFFF59D), bulb)!;
    canvas.drawCircle(const Offset(12, 14.2), 2.1, Paint()..color = lamp);
    canvas.drawRRect(
      RRect.fromRectAndRadius(const Rect.fromLTWH(8.0, 9.4, 2.0, 4.8), const Radius.circular(1)),
      Paint()..color = Colors.white.withValues(alpha: 0.2 + 0.7 * bulb),
    );

    canvas.drawRRect(
      RRect.fromRectAndRadius(const Rect.fromLTWH(3.8, 17.6, 16.4, 3.8), const Radius.circular(1.4)),
      Paint()..color = base,
    );
  }

  @override
  bool shouldRepaint(_SirenPainter old) => old.rays != rays || old.bulb != bulb || old.base != base;
}

/// Premium 3D clay calendar (transparent PNG, Fixora teal) for Book Service.
class BookingIcon extends StatefulWidget {
  const BookingIcon({super.key, this.size = 30, this.animate = true});

  static const assetPath = 'assets/images/book_service_calendar_3d.png';

  final double size;
  final bool animate;

  @override
  State<BookingIcon> createState() => _BookingIconState();
}

class _BookingIconState extends State<BookingIcon> with SingleTickerProviderStateMixin {
  late final AnimationController _float =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 2600));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final still = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (widget.animate && !still) {
      if (!_float.isAnimating) _float.repeat(reverse: true);
    } else {
      _float
        ..stop()
        ..value = 0.5;
    }
  }

  @override
  void dispose() {
    _float.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: AnimatedBuilder(
        animation: _float,
        builder: (context, child) {
          final t = Curves.easeInOut.transform(_float.value);
          return Transform.translate(
            offset: Offset(0, (0.5 - t) * 1.2),
            child: child,
          );
        },
        // White-backed 3D calendar, clipped round by the badge.
        child: ClipOval(
          child: SizedBox(
            width: widget.size,
            height: widget.size,
            child: Image.asset(
              BookingIcon.assetPath,
              fit: BoxFit.cover,
              alignment: Alignment.center,
              filterQuality: FilterQuality.high,
              gaplessPlayback: true,
              errorBuilder: (_, __, ___) => Icon(
                Icons.calendar_month_rounded,
                size: widget.size * 0.72,
                color: AppColors.link,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
