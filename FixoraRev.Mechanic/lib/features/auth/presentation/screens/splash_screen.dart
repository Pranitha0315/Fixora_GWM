import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../app/router/route_names.dart';
import '../../../../core/di/app_services.dart';
import '../../../../core/utils/nav.dart';

/// Full-bleed brand splash matching the FIXORA REV logo artwork.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _spin = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1200),
  )..repeat();

  @override
  void initState() {
    super.initState();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    Future<void>.delayed(const Duration(milliseconds: 2800)).then((_) {
      if (!mounted) return;
      context.goRoute(
        AppServices.auth.isLoggedIn ? RouteNames.shell : RouteNames.login,
      );
    });
  }

  @override
  void dispose() {
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    _spin.dispose();
    super.dispose();
  }

  // splash_art.png is 576×1024; logo centered, loader in lower band.
  static const _artW = 576.0;
  static const _artH = 1024.0;
  static const _spinnerCenterFrac = 0.78;
  static const _brandOrange = Color(0xFFE85A1A);

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(
        statusBarColor: Colors.transparent,
      ),
      child: Scaffold(
        backgroundColor: Colors.white,
        body: LayoutBuilder(
          builder: (context, constraints) {
            final screenW = constraints.maxWidth;
            final screenH = constraints.maxHeight;

            final scale = math.max(screenW / _artW, screenH / _artH);
            final dispW = _artW * scale;
            final dispH = _artH * scale;
            final left = (screenW - dispW) / 2;
            final top = (screenH - dispH) / 2;
            final spinnerY = top + dispH * _spinnerCenterFrac;

            return ClipRect(
              child: Stack(
                fit: StackFit.expand,
                children: [
                  Positioned(
                    left: left,
                    top: top,
                    width: dispW,
                    height: dispH,
                    child: Image.asset(
                      'assets/images/splash_art.png',
                      fit: BoxFit.fill,
                      filterQuality: FilterQuality.high,
                      semanticLabel:
                          'Fixora Rev – Your Garage. Our Technology.',
                    ),
                  ),
                  Positioned(
                    left: (screenW - 36) / 2,
                    top: spinnerY - 18,
                    width: 36,
                    height: 36,
                    child: AnimatedBuilder(
                      animation: _spin,
                      builder: (_, __) => CustomPaint(
                        painter: _ArcSpinnerPainter(
                          progress: _spin.value,
                          color: _brandOrange,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}

class _ArcSpinnerPainter extends CustomPainter {
  _ArcSpinnerPainter({required this.progress, required this.color});

  final double progress;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = size.width / 2 - 3;
    final track = Paint()
      ..color = color.withValues(alpha: 0.18)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.5
      ..strokeCap = StrokeCap.round;
    final arc = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.5
      ..strokeCap = StrokeCap.round;

    canvas.drawCircle(center, radius, track);
    final start = progress * math.pi * 2 - math.pi / 2;
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius),
      start,
      math.pi * 1.15,
      false,
      arc,
    );
  }

  @override
  bool shouldRepaint(covariant _ArcSpinnerPainter oldDelegate) =>
      oldDelegate.progress != progress || oldDelegate.color != color;
}
